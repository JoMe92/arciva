import ArcivaCore
import WebKit

/// Answers all requests of the interface: with files of the app, or with what the server says.
/// WebKit calls it on the main thread and wants its answers there.
final class PageSource: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
    private let origin: String?
    private var running: [ObjectIdentifier: URLSessionDataTask] = [:]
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
            let load = session.dataTask(with: request)
            running[ObjectIdentifier(task)] = load
            waiting[load.taskIdentifier] = task
            load.resume()
        case .unknown:
            answer(task, url, status: 404, type: "text/plain", Data())
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        // An answer after this would end the app.
        guard let load = running.removeValue(forKey: ObjectIdentifier(task)) else { return }
        waiting[load.taskIdentifier] = nil
        load.cancel()
    }

    private func answer(_ task: WKURLSchemeTask, _ url: URL, withFile path: String) {
        let file = Bundle.main.bundleURL.appendingPathComponent("dist").appendingPathComponent(path)
        guard let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            return answer(task, url, status: 404, type: "text/plain", Data())
        }
        answer(task, url, status: 200, type: PageRequest.type(ofFile: path), data)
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
