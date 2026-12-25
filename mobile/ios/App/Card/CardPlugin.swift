import ArcivaCore
import UIKit
import UniformTypeIdentifiers

/// Lets the interface import photos from memory cards and drives.
final class CardPlugin: NSObject, Plugin, UIDocumentPickerDelegate {
    let name = "ArcivaCard"
    weak var owner: UIViewController?
    private var choice: CheckedContinuation<URL?, Never>?

    func call(_ method: String, _ options: [String: Any]) async throws -> [String: Any] {
        let importer = CardImporter.shared
        switch method {
        case "choose":
            guard let place = await choose() else { return [:] }
            return try await describe(place)
        case "start":
            guard let card = (options["tree"] as? String).flatMap({ Data(base64Encoded: $0) }) else { throw PluginError("No folder is chosen.") }
            guard let account = options["account"] as? String else { throw PluginError("Nobody is logged in.") }
            if importer.isImporting { throw PluginError("Another import is still running.") }
            let title = options["title"] as? String, name = options["name"] as? String ?? "Card"
            importer.begin(CardImport(
                card: card, name: name, account: account, project: options["project"] as? String, title: title,
                copy: options["copy"] as? Bool ?? false,
                folder: CardImport.freeFolder(title ?? options["folder"] as? String ?? name),
                photos: options["photos"] as? Int ?? 0
            ))
        case "tryAgain":
            importer.tryAgain()
        case "close":
            importer.close()
        case "status":
            break
        default:
            throw PluginError("Unknown method")
        }
        return status()
    }

    @MainActor
    private func status() -> [String: Any] {
        let importer = CardImporter.shared, state = importer.state
        guard let card = state.current else { return [:] }
        var answer: [String: Any] = [
            "name": card.name, "copy": card.copy, "project": card.project ?? NSNull(), "photos": card.photos,
            "done": state.done, "finished": state.finished, "problem": state.problem ?? NSNull(),
            "failed": state.failures.map { ["name": $0.name, "reason": $0.reason] },
        ]
        if let progress = importer.progress {
            answer["done"] = progress.done
            answer["photos"] = progress.total
            answer["sending"] = progress.name
            answer["bytes"] = progress.bytes
            answer["totalBytes"] = progress.totalBytes
        }
        return answer
    }

    // MARK: Choosing

    /// Nil without a choice.
    @MainActor
    private func choose() async -> URL? {
        guard let owner, choice == nil else { return nil }
        return await withCheckedContinuation { done in
            choice = done
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
            picker.delegate = self
            owner.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt places: [URL]) {
        choice?.resume(returning: places.first)
        choice = nil
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        choice?.resume(returning: nil)
        choice = nil
    }

    /// What is in a folder. Thousands of files take a while, so not on the main thread.
    nonisolated func describe(_ place: URL) async throws -> [String: Any] {
        let isOpen = place.startAccessingSecurityScopedResource()
        defer { if isOpen { place.stopAccessingSecurityScopedResource() } }
        guard let files = try? MediaFolder(place).files(), let card = try? place.bookmarkData() else {
            throw PluginError("This folder cannot be read.")
        }
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let values = try? documents.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        return [
            "tree": card.base64EncodedString(), "name": place.lastPathComponent, "photos": files.count,
            "bytes": files.reduce(0) { $0 + $1.size },
            "freeBytes": values?.volumeAvailableCapacityForImportantUsage ?? 0, "canCopy": true,
        ]
    }
}
