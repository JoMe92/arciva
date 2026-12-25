import ArcivaCore
import Foundation

/// The server that this device is connected with.
enum Server {
    private static let key = "server"

    static var saved: String? {
        get { UserDefaults.standard.string(forKey: key) }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }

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

    /// For what is kept on the device. A redirect is no answer of the server.
    static func loadWithoutRedirects(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let (data, answer) = try await session.data(for: request, delegate: NoRedirects())
        guard let answer = answer as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, answer)
    }

    static func find(_ input: String) async throws -> String {
        let session = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        return try await ServerFinder { request in
            let (data, answer) = try await session.data(for: request)
            guard let answer = answer as? HTTPURLResponse else { throw URLError(.badServerResponse) }
            return (data, answer)
        }.find(input)
    }

    /// What the app itself asks the server, with the same login.
    static func api(_ origin: String, mobileData: Bool) -> ArcivaApi {
        ArcivaApi(origin: origin) { request in
            var request = request
            request.allowsExpensiveNetworkAccess = mobileData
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
