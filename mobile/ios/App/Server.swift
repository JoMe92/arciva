import ArcivaCore
import Foundation
import Network

/// The server that this device is connected with.
enum Server {
    private static let key = "server"
    private static let identity = "server-identity"

    static var saved: String? {
        get { UserDefaults.standard.string(forKey: key) }
        set {
            UserDefaults.standard.set(newValue, forKey: key)
            UserDefaults.standard.removeObject(forKey: identity)
            lock.withLock { known = nil }
        }
    }

    /// Afterwards the app is connected with this server.
    static func save(_ found: ServerFinder.Found) {
        saved = found.origin
        UserDefaults.standard.set(found.identity, forKey: identity)
    }

    private static var known: (origin: String, check: ServerCheck)?
    private static let lock = NSLock()

    /// Has to say yes before the login goes to the server.
    static func check(_ origin: String) -> ServerCheck {
        lock.withLock {
            if let known, known.origin == origin { return known.check }
            let question = ServerQuestion(load: ask, isProof: ServerIdentity.isProof)
            let check = ServerCheck(origin: origin, identity: UserDefaults.standard.string(forKey: identity), question: question) {
                UserDefaults.standard.set($0, forKey: identity)
            }
            known = (origin, check)
            return check
        }
    }

    private static let monitor = NWPathMonitor()

    /// Another network may have another device at the address of the server.
    static func watchNetwork() {
        monitor.pathUpdateHandler = { _ in networkMayHaveChanged() }
        monitor.start(queue: .main)
    }

    static func networkMayHaveChanged() { lock.withLock { known }?.check.forget() }

    /// Has the login. The interface never sees it.
    static let session: URLSession = {
        let settings = URLSessionConfiguration.default
        settings.httpCookieStorage = .shared
        settings.httpCookieAcceptPolicy = .always
        settings.httpShouldSetCookies = true
        settings.httpMaximumConnectionsPerHost = 8
        // Pictures have addresses with their version, and may be kept.
        settings.urlCache = URLCache(memoryCapacity: 32_000_000, diskCapacity: 512_000_000)
        return URLSession(configuration: settings)
    }()

    /// Without a login. For questions about who answers.
    private static let stranger = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)

    private static func ask(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        try whole(await stranger.data(for: request))
    }

    /// For what is kept on the device. A redirect is no answer of the server.
    static func loadWithoutRedirects(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        try whole(await session.data(for: request, delegate: NoRedirects()))
    }

    private static func whole(_ got: (Data, URLResponse)) throws -> (Data, HTTPURLResponse) {
        guard let answer = got.1 as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (got.0, answer)
    }

    static func find(_ input: String) async throws -> ServerFinder.Found {
        try await ServerFinder(ServerQuestion(load: ask, isProof: ServerIdentity.isProof)).find(input)
    }

    /// What the app itself asks the server, with the same login.
    static func api(_ origin: String, mobileData: Bool) -> ArcivaApi {
        ArcivaApi(origin: origin) { request in
            var request = request
            request.allowsExpensiveNetworkAccess = mobileData
            try await check(origin).check()
            let (data, answer) = try await session.data(for: request)
            guard let answer = answer as? HTTPURLResponse else { throw URLError(.badServerResponse) }
            return (data, answer)
        }
    }

    /// Another server must not get anything of this one.
    static func forget() {
        saved = nil
        BackupSettings.forget()
        HTTPCookieStorage.shared.removeCookies(since: .distantPast)
        session.configuration.urlCache?.removeAllCachedResponses()
    }
}

private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
