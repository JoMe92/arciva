import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Whose answers are kept. Nil if nobody is logged in, and then nothing is shown or kept.
public protocol Owner: AnyObject {
    var account: String? { get set }

    /// The place for the answers that this account got.
    func store(_ account: String) -> AnswerStore
}

/// Answers the questions of the interface, if possible from the server, otherwise with what the
/// server answered last. Pictures never change under the same address, so they are asked for once.
/// The same rules as in the app for Android.
public final class OfflineServer: @unchecked Sendable {
    public struct Answer {
        public let status: Int
        public let headers: [String: String]
        public let content: Data
    }

    private struct Got {
        let status: Int
        let type: String
        let isFixed: Bool
        let content: Data

        func answer(_ caching: String) -> Answer {
            Answer(status: status, headers: ["Content-Type": type, "Cache-Control": caching], content: content)
        }
    }

    private static let me = "/auth/me"
    private static let pause: TimeInterval = 10
    private static let forever = "private, max-age=31536000, immutable"
    private static let never = "no-store"

    private let origin: String
    private let owner: Owner
    private let load: (URLRequest) async throws -> (Data, HTTPURLResponse)
    private let clock: () -> Date
    private let onChange: (Bool) -> Void
    private let lock = NSLock()
    private var isConnected = true
    /// Until then, nobody waits for a server that has just not answered.
    private var nextTry = Date.distantPast

    public var connected: Bool { lock.withLock { isConnected } }

    /// `load` adds the login and must not follow redirects. `onChange` says that the connection
    /// is gone, or that it is back.
    public init(
        origin: String, owner: Owner, load: @escaping (URLRequest) async throws -> (Data, HTTPURLResponse),
        clock: @escaping () -> Date = Date.init, onChange: @escaping (_ connected: Bool) -> Void = { _ in }
    ) {
        self.origin = origin
        self.owner = owner
        self.load = load
        self.clock = clock
        self.onChange = onChange
    }

    private var store: AnswerStore? { owner.account.map(owner.store) }

    /// In an answer: when it was kept. In a question, `first` asks for a kept answer at once.
    public static let kept = "X-Arciva-Kept"

    /// Nil if this question is not for here: then the server has to be asked directly. With
    /// `keptFirst`, nobody waits for the server if there is an older answer. The interface asks
    /// again for the present one.
    public func answer(_ path: String, keptFirst: Bool = false) async -> Answer? {
        switch Self.kind(of: path) {
        case .picture: return await picture(path)
        case .list: return await list(path, keptFirst)
        case nil: return nil
        }
    }

    private func picture(_ path: String) async -> Answer {
        if let stored = store?.find(.picture, path) { return answer(stored, Self.forever) }
        guard mayTry() else { return unavailable() }
        do {
            let got = try await ask(path, isQuick: false)
            if got.status == 200 { keep(.picture, path, got) }
            return got.answer(got.status == 200 && got.isFixed ? Self.forever : Self.never)
        } catch {
            lost()
            return unavailable()
        }
    }

    private func list(_ path: String, _ keptFirst: Bool) async -> Answer {
        let stored = store?.find(.list, path)
        if keptFirst, let stored { return answer(stored, Self.never) }
        guard mayTry() else { return stored.map { answer($0, Self.never) } ?? unavailable() }
        do {
            let got = try await ask(path, isQuick: stored != nil)
            if got.status == 200 {
                if path == Self.me { learnOwner(got) }
                keep(.list, path, got)
            }
            // A proxy answers for a server that is not there.
            if [502, 503, 504].contains(got.status), let stored { return answer(stored, Self.never) }
            return got.answer(Self.never)
        } catch {
            lost()
            return stored.map { answer($0, Self.never) } ?? unavailable()
        }
    }

    /// Brings the lists of a project up to date, after something was changed in it.
    public func refresh(_ prefix: String) async throws {
        let lists = store?.lists().filter { $0 == prefix || $0.hasPrefix(prefix + "/") || $0.hasPrefix(prefix + "?") }
        for path in lists ?? [] {
            if !connected { return }
            try await load(path)
        }
    }

    /// Loads something, so that it is here later.
    public func load(_ path: String) async throws {
        guard let kind = Self.kind(of: path), let store else { return }
        if kind == .picture, store.has(kind, path) { return }
        let got = try await ask(path, isQuick: false)
        if got.status == 200 { keep(kind, path, got) }
    }

    private func mayTry() -> Bool {
        lock.withLock {
            if isConnected { return true }
            // One question tries it again, and the others do not wait for it.
            if clock() < nextTry { return false }
            nextTry = clock() + Self.pause
            return true
        }
    }

    private func lost() {
        // The page did not wait for the answer. This says nothing about the server.
        if Task.isCancelled { return }
        set(connected: false)
    }

    private func set(connected: Bool) {
        let isNew = lock.withLock {
            if !connected { nextTry = clock() + Self.pause }
            defer { isConnected = connected }
            return isConnected != connected
        }
        if isNew { onChange(connected) }
    }

    private func ask(_ path: String, isQuick: Bool) async throws -> Got {
        guard let url = URL(string: origin + path) else { throw URLError(.badURL) }
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: isQuick ? 10 : 60)
        let (content, answer) = try await load(request)
        // The login page of a hotel, for example. It is not the server.
        if (300..<400).contains(answer.statusCode) { throw URLError(.cannotParseResponse) }
        if answer.statusCode == 401 { owner.account = nil }
        set(connected: true)
        return Got(
            status: answer.statusCode,
            type: answer.value(forHTTPHeaderField: "Content-Type") ?? "application/octet-stream",
            isFixed: answer.value(forHTTPHeaderField: "Cache-Control")?.contains("immutable") == true,
            content: content
        )
    }

    private func learnOwner(_ got: Got) {
        struct Account: Decodable { let id: String }
        owner.account = try? JSONDecoder().decode(Account.self, from: got.content).id
    }

    private func keep(_ kind: AnswerStore.Kind, _ path: String, _ got: Got) {
        let isExpected: Bool
        switch kind {
        case .list: isExpected = got.type.hasPrefix("application/json")
        // Otherwise the address names an older version than what came.
        case .picture: isExpected = got.type.hasPrefix("image/") && got.isFixed
        }
        // If the device is full, everything still works with a connection.
        if isExpected { try? store?.keep(kind, path, type: got.type, got.content, now: clock()) }
    }

    private func answer(_ stored: StoredAnswer, _ caching: String) -> Answer {
        let savedAt = String(Int(stored.savedAt.timeIntervalSince1970 * 1_000))
        return Answer(
            status: 200, headers: ["Content-Type": stored.type, "Cache-Control": caching, Self.kept: savedAt],
            content: stored.content
        )
    }

    private func unavailable() -> Answer {
        Answer(
            status: 503, headers: ["Content-Type": "application/json", "Cache-Control": Self.never],
            content: Data(#"{"detail": "There is no connection to the server, and this device has not kept this."}"#.utf8)
        )
    }

    // MARK: What can be kept

    private static let id = "[0-9a-f-]{36}"

    /// Their address has the version of the picture.
    private static let pictures = [
        "/v1/assets/\(id)/(thumbs|derivatives)/\\w+\\?(.*&)?v=.+",
        "/v1/assets/\(id)/developed/[\\w.-]+/\\w+\\?(.*&)?v=.+",
        "/v1/assets/\(id)/preview\\?(.*&)?v=.+",
        "/v1/assets/\(id)/edit-images/\\w+",
    ].joined(separator: "|")

    /// What the interface needs to show photos and projects. All others need the server.
    private static let lists = [
        "/auth/me",
        "/v1/projects(/\(id)(/assets(/order)?)?)?",
        "/v1/assets/\(id)(/projects|/profiles)?",
        "/v1/image-hub/(assets(/compact)?|projects|dates|folders|facets)",
        "/v1/settings/(image-hub|pairs)", "/v1/looks", "/v1/smart-albums", "/v1/subjects",
        "/v1/creations(/\(id))?",
    ].joined(separator: "|")

    public static func kind(of path: String) -> AnswerStore.Kind? {
        func matches(_ text: Substring, _ pattern: String) -> Bool {
            text.range(of: "\\A(\(pattern))\\z", options: .regularExpression) != nil
        }
        if matches(path[...], pictures) { return .picture }
        return matches(path.prefix { $0 != "?" }, lists) ? .list : nil
    }
}
