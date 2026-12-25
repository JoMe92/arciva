/// Whether somebody has shown that the device is theirs, as in `LockState.kt` of the app for
/// Android. The clock goes on while the device sleeps.
public struct LockState {
    static let away = Duration.seconds(60)

    private let now: () -> ContinuousClock.Instant
    private var isOpen = false
    private var leftAt: ContinuousClock.Instant?

    public init(now: @escaping () -> ContinuousClock.Instant = { .now }) {
        self.now = now
    }

    /// Whoever chooses a file or answers a message comes back soon and is not asked again.
    public mutating func isLocked() -> Bool {
        if let leftAt, now() - leftAt >= Self.away { isOpen = false }
        return !isOpen
    }

    public mutating func unlock() {
        isOpen = true
        leftAt = nil
    }

    public mutating func leave() { leftAt = now() }

    public mutating func comeBack() { leftAt = nil }
}
