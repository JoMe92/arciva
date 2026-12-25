import ArcivaCore
import Photos
import WebKit

/// Answers all requests of the interface: with files of the app, or with what the server says.
/// WebKit calls it on the main thread and wants its answers there.
final class PageSource: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
    private static let largestTile: CGFloat = 1024

    private let origin: String?
    /// Requests that wait until it is clear which server answers.
    private var checks: [ObjectIdentifier: Task<Void, Never>] = [:]
    private var running: [ObjectIdentifier: URLSessionDataTask] = [:]
    private var pictures: [ObjectIdentifier: PHImageRequestID] = [:]
    private var questions: [ObjectIdentifier: Task<Void, Never>] = [:]
    private var waiting: [Int: WKURLSchemeTask] = [:]
    /// Tiles that were shown. Whoever scrolls back does not wait until they are made again.
    private let tiles: NSCache<NSURL, NSData> = {
        let cache = NSCache<NSURL, NSData>()
        cache.totalCostLimit = 16 * 1024 * 1024
        return cache
    }()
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
        case .server(let path) where answersOffline(task, url, path):
            break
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
            answer(task, url, with: PhoneLibrary.isPermitted ? PhoneLibrary.photo(id) : nil, CGSize(width: size, height: size))
        case .original(let asset, let pixels):
            let photo = MainActor.assumeIsolated { Backup.shared.original(ofAsset: asset) }
            let all = Double((photo?.asset.pixelWidth ?? 0) * (photo?.asset.pixelHeight ?? 0))
            let scale = min(1, (Double(pixels) / max(all, 1)).squareRoot())
            let size = photo.map { CGSize(width: Double($0.asset.pixelWidth) * scale, height: Double($0.asset.pixelHeight) * scale) }
            answer(task, url, with: photo, size ?? .zero, isOriginal: true)
        case .unknown:
            answer(task, url, status: 404, type: "text/plain", Data())
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // An answer after this would end the app.
        if let picture = pictures.removeValue(forKey: ObjectIdentifier(task)) {
            return PHImageManager.default().cancelImageRequest(picture)
        }
        if let question = questions.removeValue(forKey: ObjectIdentifier(task)) { return question.cancel() }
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
        let content = path.hasSuffix(".html") ? PageRequest.withRules(data) : data
        answer(task, url, status: 200, type: PageRequest.type(ofFile: path), content)
    }

    /// What can be kept on the device goes another way, because it also works without a connection.
    private func answersOffline(_ task: WKURLSchemeTask, _ url: URL, _ path: String) -> Bool {
        let request = task.request
        guard
            let server = MainActor.assumeIsolated({ Offline.shared.server }), OfflineServer.kind(of: path) != nil,
            // Films are played in parts.
            request.httpMethod ?? "GET" == "GET", request.value(forHTTPHeaderField: "Range") == nil
        else { return false }
        let key = ObjectIdentifier(task)
        questions[key] = Task { @MainActor in
            let keptFirst = request.value(forHTTPHeaderField: OfflineServer.kept) != nil
            let found = await server.answer(path, keptFirst: keptFirst)
            guard questions.removeValue(forKey: key) != nil else { return }
            answer(task, url, status: found?.status ?? 404, headers: found?.headers ?? [:], found?.content ?? Data())
        }
        return true
    }

    /// A photo of this device that the server does not have yet.
    private func answer(
        _ task: WKURLSchemeTask, _ url: URL, with photo: PhonePhoto?, _ size: CGSize, isOriginal: Bool = false
    ) {
        guard let photo else {
            return answer(task, url, status: 404, type: "text/plain", Data())
        }
        // A photo that was edited on the device is another picture.
        let changed = Int(photo.asset.modificationDate?.timeIntervalSince1970 ?? 0)
        let isTile = !isOriginal && size.width <= Self.largestTile
        let tile = URL(string: "\(url.absoluteString)#\(changed)").map { $0 as NSURL }
        if isTile, let tile, let data = tiles.object(forKey: tile) {
            return answer(task, url, status: 200, type: "image/jpeg", data as Data)
        }
        let options = PHImageRequestOptions()
        options.deliveryMode = .highQualityFormat
        options.resizeMode = isOriginal ? .exact : .fast
        options.version = isOriginal ? .original : .current
        // The original is for times without a connection, and there is another way without it.
        options.isNetworkAccessAllowed = !isOriginal
        let key = ObjectIdentifier(task)
        // iOS may answer before it returns the number of the request.
        pictures[key] = PHInvalidImageRequestID
        let number = PHImageManager.default().requestImage(
            for: photo.asset, targetSize: size, contentMode: .aspectFit, options: options
        ) { [weak self] picture, _ in
            DispatchQueue.global(qos: .userInitiated).async {
                let data = picture?.jpegData(compressionQuality: isOriginal ? 0.97 : 0.85)
                DispatchQueue.main.async {
                    guard let self else { return }
                    if isTile, let tile, let data { self.tiles.setObject(data as NSData, forKey: tile, cost: data.count) }
                    guard self.pictures.removeValue(forKey: key) != nil else { return }
                    self.answer(task, url, status: data == nil ? 404 : 200, type: "image/jpeg", data ?? Data())
                }
            }
        }
        if pictures[key] != nil { pictures[key] = number }
    }

    private func answer(_ task: WKURLSchemeTask, _ url: URL, status: Int, type: String, _ data: Data) {
        answer(task, url, status: status, headers: ["Content-Type": type, "Cache-Control": "no-cache"], data)
    }

    private func answer(_ task: WKURLSchemeTask, _ url: URL, status: Int, headers: [String: String], _ data: Data) {
        let headers = headers.merging(["Content-Length": String(data.count)]) { $1 }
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
