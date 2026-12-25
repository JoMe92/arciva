import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The server answered, but not with what was asked for.
public struct ApiError: LocalizedError, Equatable {
    public let status: Int
    public let text: String
    public var errorDescription: String? { text }
}

/// An upload that was announced. The server keeps what arrived for a day.
public struct OpenUpload: Codable, Equatable {
    public let assetId: String
    public let token: String
    public var known = false

    public init(assetId: String, token: String, known: Bool = false) {
        self.assetId = assetId
        self.token = token
        self.known = known
    }
}

/// The part of the API that the app itself uses. The same as in the app for Android.
public struct ArcivaApi {
    public struct Received: Decodable, Equatable {
        public let received: Int64
        public let complete: Bool
    }

    private struct Account: Decodable { let id: String }
    private struct Checked: Decodable {
        struct File: Decodable { let sha256: String, state: String }
        let files: [File]
    }
    private struct Announced: Decodable {
        let asset_id: String, upload_token: String
        let known: Bool?
    }
    private struct Problem: Decodable { let detail: String }
    private struct Anything: Decodable {}

    private let origin: String
    private let load: (URLRequest) async throws -> (Data, HTTPURLResponse)

    /// `load` adds the login.
    public init(origin: String, load: @escaping (URLRequest) async throws -> (Data, HTTPURLResponse)) {
        self.origin = origin
        self.load = load
    }

    /// The ID of the account that is logged in.
    public func account() async throws -> String {
        try await answer(to: request("GET", "/auth/me"), Account.self).id
    }

    /// What the account has of these files: `new`, `present`, `trashed` or `deleted`.
    public func check(_ checksums: [String]) async throws -> [String: String] {
        if checksums.isEmpty { return [:] }
        let sent = try request("POST", "/v1/uploads/check", json: ["checksums": checksums])
        let files = try await answer(to: sent, Checked.self).files
        return Dictionary(files.map { ($0.sha256, $0.state) }, uniquingKeysWith: { $1 })
    }

    public func begin(name: String, type: String, folder: String?, size: Int64, sha256: String, project: String? = nil) async throws -> OpenUpload {
        let place = project.map { "/v1/projects/\($0)" } ?? "/v1"
        let sent = try request("POST", place + "/uploads/init", json: [
            "filename": name, "mime": type, "size_bytes": size, "sha256": sha256, "folder": folder ?? NSNull(),
        ])
        let answer = try await answer(to: sent, Announced.self)
        return OpenUpload(assetId: answer.asset_id, token: answer.upload_token, known: answer.known ?? false)
    }

    /// Can be called again: the server keeps the project that has this ID.
    public func createProject(_ id: String, title: String) async throws {
        _ = try await answer(to: request("POST", "/v1/projects", json: ["id": id, "title": title]), Anything.self)
    }

    public func received(_ upload: OpenUpload) async throws -> Received {
        try await answer(to: request("GET", "/v1/uploads/\(upload.assetId)", token: upload.token), Received.self)
    }

    /// Sends the part of a file that begins with the byte at `offset`.
    public func send(_ upload: OpenUpload, _ part: Data, offset: Int64) async throws {
        var sent = try request("PUT", "/v1/uploads/\(upload.assetId)", token: upload.token)
        sent.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        sent.setValue(String(offset), forHTTPHeaderField: "Upload-Offset")
        sent.httpBody = part
        _ = try await answer(to: sent, Anything.self)
    }

    public func complete(_ upload: OpenUpload) async throws {
        let sent = try request("POST", "/v1/uploads/complete", token: upload.token, json: ["asset_id": upload.assetId])
        _ = try await answer(to: sent, Anything.self)
    }

    private func request(_ method: String, _ path: String, token: String? = nil, json: [String: Any]? = nil) throws -> URLRequest {
        guard let url = URL(string: origin + path) else { throw URLError(.badURL) }
        // The server reads a large file again before it answers.
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 120)
        request.sayWhoAsks()
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue(token, forHTTPHeaderField: "X-Upload-Token") }
        if let json {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject: json)
        }
        return request
    }

    private func answer<T: Decodable>(to request: URLRequest, _ type: T.Type) async throws -> T {
        let (data, answer) = try await load(request)
        guard (200..<300).contains(answer.statusCode) else {
            let detail = try? JSONDecoder().decode(Problem.self, from: data).detail
            throw ApiError(status: answer.statusCode, text: detail ?? "The server answered with \(answer.statusCode).")
        }
        // Otherwise it was a proxy or the login page of a hotel, for example.
        guard let read = try? JSONDecoder().decode(type, from: data) else { throw URLError(.cannotParseResponse) }
        return read
    }
}
