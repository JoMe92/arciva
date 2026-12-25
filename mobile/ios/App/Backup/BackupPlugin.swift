import ArcivaCore
import Photos

/// Lets the interface show and change the backup of the device.
final class BackupPlugin: Plugin {
    let name = "ArcivaBackup"

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        switch method {
        case "status":
            break
        case "allow":
            _ = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        case "change":
            if let mobileData = options["mobileData"] as? Bool { BackupSettings.mobileData = mobileData }
            if let albums = options["albums"] as? [String] { BackupSettings.albums = Set(albums) }
            if let enabled = options["enabled"] as? Bool { try await turn(on: enabled) }
            Backup.shared.start(anew: true)
        case "run":
            Backup.shared.start(anew: true, tryAgain: true)
        default:
            throw PluginError("Unknown method")
        }
        return try await status()
    }

    @MainActor
    private func turn(on: Bool) async throws {
        guard on else {
            BackupSettings.account = nil
            return
        }
        guard let origin = Server.saved else { throw PluginError("No server is chosen.") }
        do {
            BackupSettings.account = try await Server.api(origin, mobileData: true).account()
            BackupSettings.problem = nil
        } catch let error as ApiError {
            throw PluginError(error.text)
        } catch {
            throw PluginError("The server does not answer.")
        }
    }

    @MainActor
    private func status() async throws -> [String: Any] {
        var answer: [String: Any] = [
            "enabled": BackupSettings.enabled,
            "mobileData": BackupSettings.mobileData,
            "problem": BackupSettings.problem ?? NSNull(),
            "completedAt": BackupSettings.completedAt,
            "permitted": PhoneLibrary.isPermitted,
        ]
        guard PhoneLibrary.isPermitted else { return answer }
        if let sending = Backup.shared.progress {
            answer["sending"] = ["name": sending.name, "sent": sending.sent, "size": sending.size]
        }
        answer["running"] = Backup.shared.isRunning
        let log = try BackupSettings.account.map(Backup.shared.log)
        return answer.merging(await Self.photos(of: log, in: BackupSettings.albums)) { $1 }
    }

    private nonisolated static func photos(of log: BackupLog?, in chosen: Set<String>?) async -> [String: Any] {
        let entries = log?.entries ?? [:]
        let photos = PhoneLibrary.shared.photos(in: chosen)
        var done = 0
        var failed: [[String: Any]] = []
        for photo in photos {
            switch BackupState(photo, entries) {
            case .waiting: break
            case .done: done += 1
            case .failed(let reason): failed.append(["name": entries[photo.key]?.name ?? "Photo", "reason": reason])
            }
        }
        let albums = PhoneLibrary.shared.albums().map { album -> [String: Any] in
            let isChosen = (chosen ?? [PhoneLibrary.everything]).contains(album.id)
            return ["id": album.id, "name": album.name, "photos": album.count, "chosen": isChosen]
        }
        return ["albums": albums, "photos": photos.count, "done": done, "failed": failed]
    }
}
