import ArcivaCore
import UIKit

/// Imports memory cards and drives that are connected with the device.
@MainActor
final class CardImporter {
    struct Progress {
        let name: String
        let done: Int
        let total: Int
        let bytes: Int64
        let totalBytes: Int64
    }

    private struct CardGone: Error {}
    private struct OtherAccount: Error {}

    static let shared = CardImporter()

    private(set) var state = CardState.load() { didSet { state.save() } }
    private(set) var progress: Progress?
    private(set) var run: (id: UUID, task: Task<Void, Never>)?

    var hasWork: Bool { !state.copied.isEmpty || isImporting }
    var isImporting: Bool { state.current != nil && !state.finished }

    // MARK: What the user does

    func begin(_ wanted: CardImport) {
        var next = CardState()
        next.current = wanted
        next.copied = state.copied
        state = next
        start(anew: true)
    }

    func tryAgain() {
        state.finished = false
        state.problem = nil
        state.failures = []
        start(anew: true)
    }

    /// Stops the import, or takes its result away. What has arrived stays, and copies are still sent.
    func close() {
        let wasCopying = isImporting && state.current?.copy == true
        if let current = state.current, wasCopying { state.copied.append(current) }
        var next = CardState()
        next.copied = state.copied
        state = next
        progress = nil
        start(anew: true)
    }

    /// Another server gets nothing of it. The copies stay in the app Files.
    func forgetAll() {
        run?.task.cancel()
        run = nil
        progress = nil
        state = CardState()
    }

    // MARK: The work

    /// Goes on with what is left. Copies wait for a network that costs nothing.
    func start(anew: Bool = false) {
        guard hasWork else {
            run?.task.cancel()
            run = nil
            return
        }
        if run != nil, !anew { return }
        let before = run?.task
        before?.cancel()
        let id = UUID()
        run = (id, Task {
            await before?.value
            while !Task.isCancelled {
                await work()
                if !isImporting { break }
                // The server does not answer. The card is still there, so it tries it again.
                try? await Task.sleep(nanoseconds: 20_000_000_000)
            }
            guard run?.id == id else { return }
            run = nil
            progress = nil
            UIApplication.shared.isIdleTimerDisabled = false
        })
    }

    private func work() async {
        if isImporting, let card = state.current {
            // iOS stops the app soon after the screen turns off.
            UIApplication.shared.isIdleTimerDisabled = true
            state.failures = []
            do {
                try await self.import(card)
                end(nil)
            } catch {
                if Task.isCancelled { return }
                switch error {
                case let error as ApiError where error.status == 401: end("signed-out")
                // It tries it again by itself.
                case let error as ApiError: state.problem = error.text
                case is CardGone, is MediaFolder.Gone: end("card-gone")
                case is MediaFolder.NoSpace: end("no-space")
                case is OtherAccount: end("other-account")
                case ServerQuestion.Problem.otherServer: state.problem = "other-server"
                default: state.problem = "no-connection"
                }
            }
            progress = nil
            UIApplication.shared.isIdleTimerDisabled = false
        }
        guard Backup.shared.mayUseNetwork else { return }
        for copied in state.copied {
            // The next start tries it again.
            do { try await sendCopies(copied) } catch { return }
        }
    }

    /// With a problem, the user has to do something and starts it again.
    private func end(_ problem: String?) {
        state.problem = problem
        state.finished = true
    }

    private func `import`(_ card: CardImport) async throws {
        var isOld = false
        guard let place = try? URL(resolvingBookmarkData: card.card, bookmarkDataIsStale: &isOld) else { throw CardGone() }
        let isOpen = place.startAccessingSecurityScopedResource()
        defer { if isOpen { place.stopAccessingSecurityScopedResource() } }
        let folder = MediaFolder(place)
        let files = try await Self.files(folder, card.project)
        if files.isEmpty { throw CardGone() }
        if card.copy {
            try await copy(files, to: card.copies, from: folder)
            state.copied.append(card)
        } else {
            try await send(files, of: card, from: folder)
        }
    }

    private nonisolated static func files(_ folder: MediaFolder, _ project: String?) async throws -> [MediaFile] {
        try folder.files(project: project)
    }

    private nonisolated static func keep(_ file: MediaFile, in folder: MediaFolder) async throws {
        try folder.keep(file)
    }

    private func copy(_ files: [MediaFile], to place: URL, from card: MediaFolder) async throws {
        do {
            try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
            // It may be a whole card, and the server gets it soon.
            var place = place, values = URLResourceValues()
            values.isExcludedFromBackup = true
            try place.setResourceValues(values)
        } catch {
            throw MediaFolder.NoSpace()
        }
        let folder = MediaFolder(place), count = Count(files)
        for file in files {
            try Task.checkCancellation()
            progress = count.progress(file)
            do {
                try await Self.keep(file, in: folder)
            } catch is UnreadableFile {
                try await add(file, "The file cannot be read.", from: card)
            }
            count.finish(file)
            state.done = count.done
        }
    }

    /// One bad file, or somebody has pulled out the card.
    private func add(_ file: SourceFile, _ reason: String, from card: MediaFolder) async throws {
        guard let files = try? await Self.files(card, nil), !files.isEmpty else { throw CardGone() }
        state.failures.append(.init(name: file.name, reason: reason))
    }

    private func send(_ files: [MediaFile], of card: CardImport, from folder: MediaFolder) async throws {
        let (api, log) = try await prepare(card, mobileData: true)
        let entries = log.entries, count = Count(files)
        let waiting = files.filter { file in
            let isDone = entries[file.key].map { $0.version == file.version && $0.state == .done } ?? false
            if isDone { count.finish(file) }
            return !isDone
        }
        try await sender(api, log, onProgress: { [weak self] file, sent in
            self?.progress = count.progress(file, sent)
        }, onFinished: { [weak self] file, reason in
            if let reason { try await self?.add(file, reason, from: folder) }
            count.finish(file)
            self?.state.done = count.done
        }).send(waiting)
    }

    /// Each copy goes as soon as the server has the photo. Those that it does not want stay.
    private func sendCopies(_ card: CardImport) async throws {
        let folder = MediaFolder(card.copies)
        var failures: [CardState.Failure] = []
        if let files = try? await Self.files(folder, card.project), !files.isEmpty {
            let (api, log) = try await prepare(card, mobileData: BackupSettings.mobileData)
            try await sender(api, log, onProgress: { _, _ in }, onFinished: { file, reason in
                if let reason {
                    failures.append(.init(name: file.name, reason: "\(reason) It is in the app Files, under Arciva."))
                } else if let place = file.place {
                    try? FileManager.default.removeItem(at: place)
                }
            }).send(files)
        }
        if (try? await Self.files(folder, nil))?.isEmpty ?? true {
            try? FileManager.default.removeItem(at: card.copies)
        }
        state.copied.removeAll { $0 == card }
        if failures.isEmpty || isImporting { return }
        // Nobody would notice it otherwise.
        var next = CardState(current: card, copied: state.copied, finished: true, failures: failures)
        next.done = card.photos - failures.count
        state = next
    }

    private func prepare(_ card: CardImport, mobileData: Bool) async throws -> (ArcivaApi, BackupLog) {
        guard let origin = Server.saved else { throw URLError(.badURL) }
        let api = Server.api(origin, mobileData: mobileData)
        guard try await api.account() == card.account else { throw OtherAccount() }
        if let project = card.project, let title = card.title { try await api.createProject(project, title: title) }
        return (api, try Backup.shared.log(of: card.account + " card"))
    }

    private func sender(
        _ api: ArcivaApi, _ log: BackupLog, onProgress: @escaping @MainActor (SourceFile, Int64) -> Void,
        onFinished: @escaping @MainActor (SourceFile, String?) async throws -> Void
    ) -> Sender {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("sending-card")
        return Sender(api: api, log: log, folder: folder, onProgress: { file, sent, _ in
            Task { @MainActor in onProgress(file, sent) }
        }, onFinished: { file, reason in try await onFinished(file, reason) })
    }

    @MainActor
    private final class Count {
        private let total: Int
        private let totalBytes: Int64
        private(set) var done = 0
        private var bytes: Int64 = 0

        init(_ files: [MediaFile]) {
            total = files.count
            totalBytes = files.reduce(0) { $0 + $1.size }
        }

        func progress(_ file: SourceFile, _ part: Int64 = 0) -> Progress {
            Progress(name: file.name, done: done, total: total, bytes: bytes + part, totalBytes: totalBytes)
        }

        func finish(_ file: SourceFile) {
            done += 1
            bytes += (file as? MediaFile)?.size ?? 0
        }
    }
}
