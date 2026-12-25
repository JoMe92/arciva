import ArcivaCore
import WebKit

/// Lets the interface choose the server.
final class ServerPlugin: Plugin {
    let name = "ArcivaServer"
    private let onChanged: () -> Void

    init(onChanged: @escaping () -> Void) {
        self.onChanged = onChanged
    }

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        switch method {
        case "connect":
            do {
                Server.saved = try await Server.find(options["address"] as? String ?? "")
            } catch let problem as ServerFinder.Problem {
                throw PluginError(problem.text)
            }
        case "disconnect":
            Backup.shared.stop()
            CardImporter.shared.forgetAll()
            Offline.shared.forgetAll()
            Server.forget()
            // What the interface keeps on the device belongs to the server.
            await WKWebsiteDataStore.default().removeData(
                ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast
            )
        default:
            throw PluginError("Unknown method")
        }
        // After the answer, because the page ends with it.
        DispatchQueue.main.async(execute: onChanged)
        return [:]
    }
}
