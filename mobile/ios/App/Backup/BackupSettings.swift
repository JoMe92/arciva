import Foundation

/// What the user has chosen, and how the last run ended.
enum BackupSettings {
    private static let stored = UserDefaults.standard

    static var enabled: Bool { account != nil }

    /// The account that gets the photos. Nobody else who logs in on this device does.
    static var account: String? {
        get { stored.string(forKey: "backup-account") }
        set { stored.set(newValue, forKey: "backup-account") }
    }

    static var mobileData: Bool {
        get { stored.bool(forKey: "backup-mobile-data") }
        set { stored.set(newValue, forKey: "backup-mobile-data") }
    }

    /// IDs of the albums. Nil until the user has chosen: then it is everything.
    static var albums: Set<String>? {
        get { stored.stringArray(forKey: "backup-albums").map(Set.init) }
        set { stored.set(newValue?.sorted(), forKey: "backup-albums") }
    }

    /// Why the last run could not go on. The interface knows some of them, see `backup.ts`.
    static var problem: String? {
        get { stored.string(forKey: "backup-problem") }
        set { stored.set(newValue, forKey: "backup-problem") }
    }

    /// When everything was on the server, in milliseconds.
    static var completedAt: Double {
        get { stored.double(forKey: "backup-completed-at") }
        set { stored.set(newValue, forKey: "backup-completed-at") }
    }

    static func forget() {
        for key in ["account", "mobile-data", "albums", "problem", "completed-at"] {
            stored.removeObject(forKey: "backup-\(key)")
        }
    }
}
