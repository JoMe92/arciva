import ArcivaCore
import BackgroundTasks
import Network
import UIKit

/// Sends the photos that the server does not have yet: while the app is open, for a moment after
/// it was closed, and whenever iOS gives it time in the background.
@MainActor
final class Backup {
    struct Progress {
        let name: String
        let sent: Int64
        let size: Int64
    }

    static let shared = Backup()
    // Info.plist has them as well.
    private nonisolated static let longTask = "io.github.jome92.arciva.backup"
    private nonisolated static let shortTask = "io.github.jome92.arciva.new-photos"

    private(set) var progress: Progress?
    private var run: (id: UUID, task: Task<Void, Never>)?
    private var later: Task<Void, Never>?
    private var logs: [String: BackupLog] = [:]
    private let monitor = NWPathMonitor()
    private var network: NWPath?

    var isRunning: Bool { run != nil }

    /// Photos wait until the device is in a network that costs nothing, unless the user wants it.
    var mayUseNetwork: Bool {
        network?.status == .satisfied && (BackupSettings.mobileData || network?.isExpensive == false)
    }

    /// Has to be called before the app has finished its launch.
    func prepare() {
        for name in [Self.longTask, Self.shortTask] {
            BGTaskScheduler.shared.register(forTaskWithIdentifier: name, using: .main) { task in
                MainActor.assumeIsolated { self.work(in: task) }
            }
        }
        monitor.pathUpdateHandler = { path in
            Task { @MainActor in
                self.network = path
                self.start()
                CardImporter.shared.start()
            }
        }
        monitor.start(queue: .main)
    }

    func log(of account: String) throws -> BackupLog {
        let owner = "\(Server.saved ?? "") \(account)"
        if let log = logs[owner] { return log }
        let folder = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let log = try BackupLog(folder: folder, account: owner)
        logs[owner] = log
        return log
    }

    /// The photo of this device from which one of the server was made, if it is still the same.
    func original(ofAsset id: String) -> PhonePhoto? {
        guard
            let account = BackupSettings.account, PhoneLibrary.isPermitted,
            // Somebody else may use the app at the moment.
            Offline.shared.owner?.account == account,
            let file = try? log(of: account).file(ofAsset: id), let photo = PhoneLibrary.photo(file.key),
            photo.version == file.version
        else { return nil }
        return photo
    }

    /// Goes on with what waits. `anew` is for changed settings, which a run does not know yet.
    func start(anew: Bool = false, tryAgain: Bool = false) {
        PhoneLibrary.shared.watch { Task { @MainActor in self.start() } }
        guard let origin = Server.saved, let account = BackupSettings.account else { return stop() }
        guard PhoneLibrary.isPermitted else {
            BackupSettings.problem = "not-permitted"
            return stop()
        }
        if run != nil, !anew { return }
        let before = run?.task
        before?.cancel()
        run = nil
        guard mayUseNetwork else { return }
        let id = UUID()
        run = (id, Task {
            await before?.value
            await self.send(to: origin, account, tryAgain: tryAgain)
            guard self.run?.id == id else { return }
            self.run = nil
            self.progress = nil
            self.tryLater()
        })
    }

    /// The server may be off for a moment. In the background, iOS says when it goes on.
    private func tryLater() {
        later?.cancel()
        guard let problem = BackupSettings.problem, ["no-connection", "other-server"].contains(problem) else { return }
        later = Task {
            try? await Task.sleep(nanoseconds: 60_000_000_000)
            if !Task.isCancelled, UIApplication.shared.applicationState == .active { start() }
        }
    }

    func stop() {
        run?.task.cancel()
        run = nil
        progress = nil
    }

    private func send(to origin: String, _ account: String, tryAgain: Bool) async {
        do {
            let api = Server.api(origin, mobileData: BackupSettings.mobileData)
            guard try await api.account() == account else {
                BackupSettings.problem = "other-account"
                return
            }
            let log = try log(of: account)
            let albums = BackupSettings.albums
            var again: [PhonePhoto] = []
            if tryAgain {
                again = await Self.photos(in: albums, log) { $0.problem != nil }
                try log.forgetFailures()
            }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent("sending")
            let sender = Sender(api: api, log: log, folder: folder) { file, sent, size in
                Task { @MainActor in
                    if self.isRunning { self.progress = Progress(name: file.name, sent: sent, size: size) }
                }
            }
            while true {
                // Photos may have been taken in the meantime, so it looks until there is nothing left.
                let waiting = again + (await Self.photos(in: albums, log, where: \.isWaiting))
                again = []
                if waiting.isEmpty { break }
                try await sender.send(waiting.lazy.flatMap(\.files).map { $0 as SourceFile })
            }
            try Task.checkCancellation()
            BackupSettings.problem = nil
            BackupSettings.completedAt = (Date().timeIntervalSince1970 * 1_000).rounded()
        } catch {
            if Task.isCancelled { return }
            switch error {
            case let error as ApiError where error.status == 401: BackupSettings.problem = "signed-out"
            case let error as ApiError: BackupSettings.problem = error.text
            case ServerQuestion.Problem.otherServer: BackupSettings.problem = "other-server"
            case is NoSpace: BackupSettings.problem = "This device has not enough free space for the backup."
            default: BackupSettings.problem = "no-connection"
            }
        }
    }

    /// Not on the main thread, because there may be many.
    nonisolated static func photos(
        in albums: Set<String>?, _ log: BackupLog, where wanted: (BackupState) -> Bool
    ) async -> [PhonePhoto] {
        let entries = log.entries
        return PhoneLibrary.shared.photos(in: albums).filter { wanted(BackupState($0, entries)) }
    }

    // MARK: In the background

    /// iOS stops the app soon after it was closed. It gets a little time for the current file,
    /// and more later.
    func leave() {
        guard BackupSettings.enabled || CardImporter.shared.hasWork else { return }
        schedule()
        let tasks = [run?.task, CardImporter.shared.run?.task].compactMap { $0 }
        if tasks.isEmpty { return }
        var time = UIBackgroundTaskIdentifier.invalid
        time = UIApplication.shared.beginBackgroundTask { tasks.forEach { $0.cancel() } }
        Task {
            for task in tasks { await task.value }
            UIApplication.shared.endBackgroundTask(time)
        }
    }

    private func schedule() {
        let long = BGProcessingTaskRequest(identifier: Self.longTask)
        long.requiresNetworkConnectivity = true
        try? BGTaskScheduler.shared.submit(long)
        try? BGTaskScheduler.shared.submit(BGAppRefreshTaskRequest(identifier: Self.shortTask))
    }

    private func work(in task: BGTask) {
        schedule()
        // The app may have been started only for this, and does not know the network yet.
        network = monitor.currentPath
        start()
        CardImporter.shared.start()
        let running = [run?.task, CardImporter.shared.run?.task].compactMap { $0 }
        task.expirationHandler = { running.forEach { $0.cancel() } }
        Task {
            for task in running { await task.value }
            task.setTaskCompleted(success: BackupSettings.problem == nil)
        }
    }
}
