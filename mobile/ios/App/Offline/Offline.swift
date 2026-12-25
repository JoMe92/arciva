import ArcivaCore
import Foundation

/// What the server answered, for the server that the app is connected with.
@MainActor
final class Offline {
    static let shared = Offline()
    /// For pictures that were shown. Those of kept projects may need more.
    private nonisolated static let pictures = 2_000_000_000
    private nonisolated static let leastSpace = 500_000_000

    private(set) var server: OfflineServer?
    private(set) var owner: DeviceOwner?

    var store: AnswerStore? { owner.flatMap { owner in owner.account.map(owner.store) } }

    /// `onChange` runs on the main thread.
    func open(_ origin: String?, onChange: @escaping (Bool) -> Void) {
        guard let origin else {
            (server, owner) = (nil, nil)
            return
        }
        let owner = DeviceOwner(origin)
        self.owner = owner
        let load = { (request: URLRequest) in
            try await Server.check(origin).check()
            return try await Server.loadWithoutRedirects(request)
        }
        server = OfflineServer(origin: origin, owner: owner, load: load, hasSpace: Self.hasSpace, onChange: { connected in
            DispatchQueue.main.async { onChange(connected) }
        })
        // Reading the size of all pictures takes a moment, and nobody waits for it.
        let store = store
        DispatchQueue.global(qos: .utility).async { store?.trim(to: Self.pictures) }
    }

    /// The rest of the space is for the photos that the user takes.
    nonisolated static func hasSpace() -> Bool {
        let folder = FileManager.default.temporaryDirectory
        let values = try? folder.resourceValues(forKeys: [.volumeAvailableCapacityKey])
        return values?.volumeAvailableCapacity ?? .max > leastSpace
    }

    func forgetAll() {
        // Otherwise an answer that is still on its way would be kept afterwards.
        server?.clear()
        (server, owner) = (nil, nil)
        DeviceOwner.forgetAll()
    }
}

final class DeviceOwner: Owner {
    private static let key = "offline-account"
    private static let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("answers")

    private let origin: String
    private let lock = NSLock()
    private var known = UserDefaults.standard.string(forKey: key)

    init(_ origin: String) {
        self.origin = origin
        // The server has all of it, so it needs no place in the backup of the device.
        var folder = Self.folder
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? folder.setResourceValues(values)
    }

    var account: String? {
        get { lock.withLock { known } }
        set {
            lock.withLock {
                if known == newValue { return }
                known = newValue
                UserDefaults.standard.set(newValue, forKey: Self.key)
            }
        }
    }

    func store(_ account: String) -> AnswerStore {
        AnswerStore(Self.folder, owner: "\(origin) \(account)")
    }

    static func forgetAll() {
        UserDefaults.standard.removeObject(forKey: key)
        try? FileManager.default.removeItem(at: folder)
    }
}
