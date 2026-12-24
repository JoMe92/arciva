import ArcivaCore
import Photos
import UIKit

/// Shares and saves files that the interface made. They come in parts, because a page passes
/// only text to the app, and a whole photo would need several times its size in memory.
final class FilesPlugin: Plugin {
    private struct Outgoing {
        let place: URL
        let type: String
    }

    private static let noSpace = "The file could not be saved. Is there enough free space?"
    let name = "ArcivaFiles"
    weak var owner: UIViewController?
    private var outgoing: [String: Outgoing] = [:]
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent("outgoing")

    init() {
        // Another app may still read what was shared last.
        let old = Date().addingTimeInterval(-24 * 60 * 60)
        let places = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: [.contentModificationDateKey])
        for place in places ?? [] {
            let changed = try? place.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate
            if changed ?? .distantPast < old { try? FileManager.default.removeItem(at: place) }
        }
    }

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        switch method {
        case "create":
            let id = UUID().uuidString
            let place = try newPlace(options["name"] as? String ?? "")
            guard FileManager.default.createFile(atPath: place.path, contents: nil) else { throw PluginError(Self.noSpace) }
            outgoing[id] = Outgoing(place: place, type: options["type"] as? String ?? "")
            return ["id": id]
        case "append":
            guard let file = (options["id"] as? String).flatMap({ outgoing[$0] }) else { throw PluginError("Unknown file") }
            guard let data = Data(base64Encoded: options["data"] as? String ?? "") else { throw PluginError("The file is damaged.") }
            do {
                let handle = try FileHandle(forWritingTo: file.place)
                defer { try? handle.close() }
                try handle.seekToEnd()
                try handle.write(contentsOf: data)
            } catch {
                throw PluginError(Self.noSpace)
            }
        case "share":
            var items: [Any] = try files(options).map(\.place)
            if let text = options["text"] as? String { items.append(text) }
            showShareSheet(items)
        case "save":
            try await save(try files(options))
            for id in options["ids"] as? [String] ?? [] {
                outgoing[id] = nil
            }
        default:
            throw PluginError("Unknown method")
        }
        return [:]
    }

    /// Moves a file that is only there for a moment.
    func keep(_ place: URL, name: String) throws -> URL {
        let kept = try newPlace(name)
        try FileManager.default.moveItem(at: place, to: kept)
        return kept
    }

    func showShareSheet(_ items: [Any]) {
        guard let owner else { return }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        // An iPad shows it beside something.
        sheet.popoverPresentationController?.sourceView = owner.view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: owner.view.bounds.midX, y: owner.view.bounds.maxY - 1, width: 1, height: 1)
        (owner.presentedViewController ?? owner).present(sheet, animated: true)
    }

    private func newPlace(_ name: String) throws -> URL {
        let own = folder.appendingPathComponent(UUID().uuidString)
        do {
            try FileManager.default.createDirectory(at: own, withIntermediateDirectories: true)
        } catch {
            throw PluginError(Self.noSpace)
        }
        return own.appendingPathComponent(FileNames.safe(name))
    }

    private func files(_ options: [String: Any]) throws -> [Outgoing] {
        let ids = options["ids"] as? [String] ?? []
        let found = ids.compactMap { outgoing[$0] }
        if found.count != ids.count { throw PluginError("Unknown file") }
        return found
    }

    /// Pictures and films go into the photos. For everything else, the user chooses a place.
    private func save(_ files: [Outgoing]) async throws {
        let media = files.filter { $0.type.hasPrefix("image/") || $0.type.hasPrefix("video/") }
        if !media.isEmpty {
            let allowed = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
            guard allowed == .authorized || allowed == .limited else {
                throw PluginError("Arciva may not add photos on this device. Allow it in the settings of iOS.")
            }
            do {
                try await PHPhotoLibrary.shared().performChanges {
                    for file in media {
                        let request = PHAssetCreationRequest.forAsset()
                        request.addResource(with: file.type.hasPrefix("video/") ? .video : .photo, fileURL: file.place, options: nil)
                    }
                }
            } catch {
                throw PluginError(Self.noSpace)
            }
        }
        let others = files.filter { file in !media.contains { $0.place == file.place } }
        if !others.isEmpty { showShareSheet(others.map(\.place)) }
    }
}
