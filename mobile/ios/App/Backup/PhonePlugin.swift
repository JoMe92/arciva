import ArcivaCore
import Photos
import QuickLook

/// The photos of the device in the interface: those that wait for the backup, and those that can go.
final class PhonePlugin: NSObject, Plugin, QLPreviewControllerDataSource {
    /// So many go with one question to the user.
    private static let atOnce = 5_000

    let name = "ArcivaPhone"
    weak var owner: UIViewController?
    private let files: FilesPlugin
    private var shown: URL?

    init(files: FilesPlugin) {
        self.files = files
    }

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        switch method {
        case "photos":
            return try await waiting()
        case "open":
            guard let photo = (options["id"] as? String).flatMap(PhoneLibrary.photo) else { throw PluginError("Unknown photo") }
            try await open(photo)
            return [:]
        case "backedUp":
            let photos = try await backedUp(days: options["days"] as? Int ?? 0)
            return ["possible": true, "photos": photos.count, "bytes": photos.reduce(0) { $0 + $1.bytes }]
        case "free":
            return try await free(days: options["days"] as? Int ?? 0)
        default:
            throw PluginError("Unknown method")
        }
    }

    /// What the server does not have yet. Only while the backup is on, which knows what is there.
    @MainActor
    private func waiting() async throws -> [String: Any] {
        guard let account = BackupSettings.account, PhoneLibrary.isPermitted else { return ["photos": [Any]()] }
        let log = try Backup.shared.log(of: account)
        let photos = await Backup.photos(in: BackupSettings.albums, log) { !$0.isDone }
        let entries = log.entries
        return ["account": account, "photos": photos.map { photo -> [String: Any] in
            // iOS tells names and sizes only slowly, so they are there once the backup has seen the file.
            let entry = entries[photo.key]
            return [
                "id": photo.key, "name": entry?.name ?? (photo.isFilm ? "Video" : "Photo"),
                "type": photo.isFilm ? "video/quicktime" : "image/jpeg", "taken": photo.taken,
                "size": entry?.size ?? 0, "problem": BackupState(photo, entries).problem ?? NSNull(),
            ]
        }]
    }

    /// No app can open a certain photo in the one of Apple. This view can also play and share it.
    @MainActor
    private func open(_ photo: PhonePhoto) async throws {
        guard let file = photo.files.last else { throw PluginError("Unknown photo") }
        do {
            let place = try files.newPlace(file.name)
            try await file.copy(to: place)
            shown = place
        } catch {
            throw PluginError("The photo cannot be opened. It may be in iCloud, and there is no connection.")
        }
        let view = QLPreviewController()
        view.dataSource = self
        owner?.present(view, animated: true)
    }

    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { shown == nil ? 0 : 1 }

    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        shown! as NSURL
    }

    // MARK: Free space

    private struct BackedUp {
        let photo: PhonePhoto
        let bytes: Int64
        let checksums: [String]
    }

    @MainActor
    private func backedUp(days: Int) async throws -> [BackedUp] {
        guard let account = BackupSettings.account, PhoneLibrary.isPermitted else { return [] }
        let log = try Backup.shared.log(of: account)
        let limit = (Date().timeIntervalSince1970 - Double(days) * 24 * 60 * 60) * 1_000
        let entries = log.entries
        // Also those of albums that are not chosen any more.
        return await Backup.photos(in: nil, log, where: \.isDone).compactMap { photo in
            guard photo.taken <= limit, photo.isWholeOnServer else { return nil }
            let files = [photo.key, photo.rawKey].compactMap { entries[$0] }.filter { $0.version == photo.version }
            let bytes = files.compactMap(\.size).reduce(0, +)
            return BackedUp(photo: photo, bytes: bytes, checksums: files.compactMap(\.sha256))
        }
    }

    /// Deletes photos that the server has. iOS asks the user once more. The interface calls it
    /// again as long as the answer says that there are more.
    @MainActor
    private func free(days: Int) async throws -> [String: Any] {
        guard let origin = Server.saved, let account = BackupSettings.account else {
            throw PluginError("The backup is off.")
        }
        let found: SpaceOnPhone<BackedUp>.Found
        do {
            let api = Server.api(origin, mobileData: true)
            guard try await api.account() == account else { throw PluginError("The backup belongs to another account.") }
            found = try await SpaceOnPhone<BackedUp>(api: api, checksums: \.checksums)
                .find(try await backedUp(days: days), limit: Self.atOnce)
        } catch let error as PluginError {
            throw error
        } catch let error as ApiError {
            throw PluginError(error.text)
        } catch {
            throw PluginError("The server does not answer. Nothing was deleted.")
        }
        var answer: [String: Any] = ["deleted": 0, "kept": found.kept, "more": found.more, "cancelled": false]
        if found.safe.isEmpty { return answer }
        let assets = found.safe.map(\.photo.asset) as NSArray
        do {
            try await PHPhotoLibrary.shared().performChanges { PHAssetChangeRequest.deleteAssets(assets) }
            answer["deleted"] = found.safe.count
        } catch let error as PHPhotosError where error.code == .userCancelled {
            answer["cancelled"] = true
        } catch {
            throw PluginError("iOS could not delete the photos.")
        }
        PhoneLibrary.shared.forget()
        return answer
    }
}
