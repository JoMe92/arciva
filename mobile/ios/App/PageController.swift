import ArcivaCore
import UIKit
import WebKit

/// Shows the interface.
final class PageController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private let origin: String?
    private let source: PageSource
    private let bars = SystemBarsPlugin()
    private let files: FilesPlugin
    private let phone: PhonePlugin
    private let cards = CardPlugin()
    private(set) var webView: WKWebView!

    /// `onServerChanged` shows the interface anew, because it belongs to the server.
    init(origin: String?, onServerChanged: @escaping () -> Void) {
        self.origin = origin
        source = PageSource(origin: origin)
        files = FilesPlugin()
        phone = PhonePlugin(files: files)
        super.init(nibName: nil, bundle: nil)
        let bridge = Bridge([ServerPlugin(onChanged: onServerChanged), files, bars, BackupPlugin(), phone, OfflinePlugin(), cards, LockPlugin()])
        let settings = WKWebViewConfiguration()
        settings.setURLSchemeHandler(source, forURLScheme: PageRequest.scheme)
        settings.userContentController.addUserScript(bridge.script(origin: origin))
        settings.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: Bridge.handler)
        settings.allowsInlineMediaPlayback = true
        // The list of devices then says that this is the app, see `devices.py`. An iPad calls
        // itself a Mac otherwise.
        settings.applicationNameForUserAgent = "ArcivaApp (\(UIDevice.current.model))"
        settings.mediaTypesRequiringUserActionForPlayback = []
        webView = WKWebView(frame: .zero, configuration: settings)
        files.owner = self
        phone.owner = self
        cards.owner = self
        Offline.shared.open(origin) { [weak self] connected in
            // `offline.ts` waits for it.
            let event = "Object.assign(new Event('arciva:connection'), { connected: \(connected) })"
            self?.webView.evaluateJavaScript("window.dispatchEvent(\(event))")
        }
        bars.owner = self
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    deinit {
        source.close()
    }

    override func loadView() {
        view = webView
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        // The pages leave room for the notch and the bars themselves.
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = .systemBackground
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        openPage()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { bars.style }

    private func openPage() {
        let address = origin == nil ? PageRequest.withoutServer : PageRequest.connected
        webView.load(URLRequest(url: URL(string: address + "/")!))
    }

    // MARK: Pages

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if url.scheme == "blob" { return action.shouldPerformDownload ? .cancel : .allow }
        guard url.scheme == PageRequest.scheme else {
            // Only the interface may talk to the app.
            if action.targetFrame?.isMainFrame ?? true { openOutside(url) }
            return .cancel
        }
        if case .server = PageRequest(url) {
            if action.targetFrame?.isMainFrame ?? true {
                download(action.request)
                return .cancel
            }
        }
        return .allow
    }

    /// Links that a browser would open in a new tab.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        if url.scheme != PageRequest.scheme {
            openOutside(url)
        } else if case .server = PageRequest(url) {
            download(action.request)
        } else {
            webView.load(action.request)
        }
        return nil
    }

    /// iOS ends the process of a page if the memory runs out.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    private func openOutside(_ url: URL) {
        guard ["http", "https", "mailto"].contains(url.scheme ?? "") else { return }
        UIApplication.shared.open(url)
    }

    /// Files of the server, such as an original. Afterwards the user chooses what happens with them.
    private func download(_ request: URLRequest) {
        guard let origin, let sent = PageRequest.forServer(request, origin: origin) else { return }
        Task { @MainActor in
            do {
                try await Server.check(origin).check()
                let (place, answer) = try await Server.session.download(for: sent)
                guard (answer as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
                let file = try files.keep(place, name: answer.suggestedFilename ?? "file")
                files.showShareSheet([file])
            } catch {
                show(String(localized: "The file could not be downloaded."))
            }
        }
    }

    // MARK: What a browser shows by itself

    private func show(_ text: String) {
        let alert = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume() })
            present(alert, animated: true)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await withCheckedContinuation { done in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: String(localized: "Cancel"), style: .cancel) { _ in done.resume(returning: false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in done.resume(returning: true) })
            present(alert, animated: true)
        }
    }
}
