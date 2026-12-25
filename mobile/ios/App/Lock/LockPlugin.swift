/// Lets the interface turn the lock of the app on and off.
final class LockPlugin: Plugin {
    let name = "ArcivaLock"

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        let lock = AppLock.shared
        switch method {
        case "status":
            break
        case "change":
            guard let enabled = options["enabled"] as? Bool else { throw PluginError("Unknown value") }
            guard lock.isPossible else { throw PluginError("This device has no code.") }
            // Also after the user has refused: then nothing has changed.
            await lock.change(enabled)
        default:
            throw PluginError("Unknown method")
        }
        return ["possible": lock.isPossible, "enabled": lock.isOn]
    }
}
