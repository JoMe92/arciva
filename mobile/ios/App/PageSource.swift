import ArcivaCore
import Photos
import WebKit

/// Answers all requests of the interface: with files of the app, or with what the server says.
/// WebKit calls it on the main thread and wants its answers there.
final class PageSource: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
    private let origin: String?
    /// Requests that wait until it is clear which server answers.
    private var checks: [ObjectIdentifier: Task<Void, Never>] = [:]
    private var running: [ObjectIdentifier: URLSessionDataTask] = [:]
    private var pictures: [ObjectIdentifier: PHImageRequestID] = [:]
    private var waiting: [Int: WKURLSchemeTask] = [:]
    private lazy var session = URLSession(configuration: Server.session.configuration, delegate: self, delegateQueue: .main)

    init(origin: String?) {
        self.origin = origin
    }

    /// Otherwise the session would keep this object forever.
    func close() {
        session.invalidateAndCancel()
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        switch PageRequest(url) {
        case .file(let path):
            answer(task, url, withFile: path)
        case .server:
            guard let origin, let request = PageRequest.forServer(task.request, origin: origin) else {
                return answer(task, url, status: 503, type: "application/json", Data(#"{"detail": "No server is chosen."}"#.utf8))
            }
            let check = Server.check(origin)
            if check.isTrusted { return send(request, for: task) }
            let key = ObjectIdentifier(task)
            checks[key] = Task { @MainActor in
                var problem: Error?
                do { try await check.check() } catch { problem = error }
                guard checks.removeValue(forKey: key) != nil else { return }
                if let problem { refuse(task, url, problem) } else { send(request, for: task) }
            }
        case .phone(let id, let size):
            answer(task, url, withPhoto: id, size: size)
        case .unknown:
            answer(task, url, status: 404, type: "text/plain", Data())
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // An answer after this would end the app.
        if let picture = pictures.removeValue(forKey: ObjectIdentifier(task)) {
            return PHImageManager.default().cancelImageRequest(picture)
        }
        if let check = checks.removeValue(forKey: ObjectIdentifier(task)) { return check.cancel() }
        guard let load = running.removeValue(forKey: ObjectIdentifier(task)) else { return }
        waiting[load.taskIdentifier] = nil
        load.cancel()
    }

    private func send(_ request: URLRequest, for task: WKURLSchemeTask) {
        let load = session.dataTask(with: request)
        running[ObjectIdentifier(task)] = load
        waiting[load.taskIdentifier] = task
        load.resume()
    }

    private func refuse(_ task: WKURLSchemeTask, _ url: URL, _ problem: Error) {
        let isOther = problem as? ServerQuestion.Problem == .otherServer
        let detail = isOther
            ? "Another server answers at this address. If yours was set up anew, choose it again."
            : "The server does not answer."
        answer(task, url, status: isOther ? 502 : 504, type: "application/json", Data(#"{"detail": "\#(detail)"}"#.utf8))
    }

    private func answer(_ task: WKURLSchemeTask, _ url: URL, withFile path: String) {
        let file = Bundle.main.bundleURL.appendingPathComponent("dist").appendingPathComponent(path)
        guard let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            return answer(task, url, status: 404, type: "text/plain", Data())
        }
        answer(task, url, status: 200, type: PageRequest.type(ofFile: path), data)
    }

    /// A photo of this device that the server does not have yet.
    private func answer(_ task: WKURLSchemeTask, _ url: URL, withPhoto id: String, size: Int) {
        guard PhoneLibrary.isPermitted, let photo = PhoneLibrary.photo(id) else {
            return answer(task, url, status: 404, type: "text/plain", Data())
        }
        let options = PHImageRequestOptions()
        options.deliveryMode = .highQualityFormat
        options.resizeMode = .fast
        options.isNetworkAccessAllowed = true
        let key = ObjectIdentifier(task)
        // iOS may answer before it returns the number of the request.
        pictures[key] = PHInvalidImageRequestID
        let number = PHImageManager.default().requestImage(
            for: photo.asset, targetSize: CGSize(width: size, height: size), contentMode: .aspectFit, options: options
        ) { [weak self] picture, _ in
            DispatchQueue.global(qos: .userInitiated).async {
                let data = picture?.jpegData(compressionQuality: 0.85)
                DispatchQueue.main.async {
                    guard let self, self.pictures.removeValue(forKey: key) != nil else { return }
                    self.answer(task, url, status: data == nil ? 404 : 200, type: "image/jpeg", data ?? Data())
                }
            }
        }
        if pictures[key] != nil { pictures[key] = number }
    }

    private func answer(_ task: WKURLSchemeTask, _ url: URL, status: Int, type: String, _ data: Data) {
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-cache"]
        guard let answer = HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers) else {
            return task.didFailWithError(URLError(.badServerResponse))
        }
        task.didReceive(answer)
        task.didReceive(data)
        task.didFinish()
    }

    // MARK: Answers of the server

    func urlSession(
        _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
        completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
    ) {
        guard
            let task = waiting[dataTask.taskIdentifier], let url = task.request.url,
            let answer = response as? HTTPURLResponse,
            let shown = HTTPURLResponse(
                url: url, statusCode: answer.statusCode, httpVersion: "HTTP/1.1",
                headerFields: PageRequest.headers(of: answer)
            )
        else { return completionHandler(.cancel) }
        task.didReceive(shown)
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        waiting[dataTask.taskIdentifier]?.didReceive(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let page = waiting.removeValue(forKey: task.taskIdentifier) else { return }
        running[ObjectIdentifier(page)] = nil
        if let error { page.didFailWithError(error) } else { page.didFinish() }
    }
}
