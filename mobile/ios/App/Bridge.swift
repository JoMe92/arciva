import WebKit

/// Something that the interface can call, as in the app for Android.
protocol Plugin: AnyObject {
    var name: String { get }
    /// Throws a `PluginError` with a sentence that the interface can show.
    @MainActor func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any]
}

struct PluginError: LocalizedError {
    let text: String
    init(_ text: String) { self.text = text }
    var errorDescription: String? { text }
}

/// Passes calls of the interface to the plugins. `frontend/src/shared/native.ts` is the other side.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    static let handler = "arciva"
    private let plugins: [String: Plugin]

    init(_ plugins: [Plugin]) {
        self.plugins = Dictionary(uniqueKeysWithValues: plugins.map { ($0.name, $0) })
    }

    /// Runs before everything else on the page.
    func script(origin: String?) -> WKUserScript {
        let known: [String: Any] = ["server": origin ?? NSNull(), "plugins": plugins.keys.sorted()]
        let json = (try? JSONSerialization.data(withJSONObject: known)).map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        let source = """
        (() => {
          const known = \(json)
          window.Capacitor = {
            ...known,
            isNativePlatform: () => true,
            nativePromise: (plugin, method, options = {}) =>
              webkit.messageHandlers.\(Self.handler).postMessage({ plugin, method, options })
                .catch((error) => { throw new Error(error?.message ?? String(error)) }),
          }
          // WebKit loses files on their way to an app, but not their bytes.
          const send = XMLHttpRequest.prototype.send
          XMLHttpRequest.prototype.send = function (body) {
            if (!(body instanceof Blob)) return send.call(this, body)
            body.arrayBuffer().then(
              (bytes) => send.call(this, bytes),
              () => this.dispatchEvent(new ProgressEvent('error'))
            )
          }
          const ask = window.fetch
          window.fetch = async (address, options) => {
            const body = options?.body
            return ask(address, body instanceof Blob ? { ...options, body: await body.arrayBuffer() } : options)
          }
        })()
        """
        return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    @MainActor
    func userContentController(
        _ controller: WKUserContentController, didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard
            message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == "arciva",
            let body = message.body as? [String: Any],
            let plugin = (body["plugin"] as? String).flatMap({ plugins[$0] }), let method = body["method"] as? String
        else { return (nil, "This does not work on this device.") }
        do {
            return (try await plugin.call(method, body["options"] as? [String: Any] ?? [:]), nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }
}
