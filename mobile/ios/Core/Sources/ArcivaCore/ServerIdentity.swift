import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
#if canImport(CryptoKit)
import CryptoKit
#endif

/// Shows that a server is the one that the user has chosen, also without HTTPS: it signs a number
/// that only this device knows. In a foreign network, another device can have the same address.
public enum ServerIdentity {
    /// A number for one question.
    static func nonce() -> String {
        var random = SystemRandomNumberGenerator()
        let bytes = (0..<32).map { _ in UInt8.random(in: .min ... .max, using: &random) }
        return Data(bytes).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    #if canImport(CryptoKit)
    /// Whether the server with this public key has signed the number.
    public static func isProof(_ identity: String, _ nonce: String, _ proof: String) -> Bool {
        guard
            let der = Data(base64Encoded: identity), let key = try? P256.Signing.PublicKey(derRepresentation: der),
            let signed = Data(base64Encoded: proof), let signature = try? P256.Signing.ECDSASignature(derRepresentation: signed)
        else { return false }
        return key.isValidSignature(signature, for: Data("arciva-identity-1\n\(nonce)".utf8))
    }
    #endif
}

/// Asks for `/health`, and who answers.
public struct ServerQuestion {
    public typealias Load = (URLRequest) async throws -> (Data, HTTPURLResponse)
    public typealias IsProof = (_ identity: String, _ nonce: String, _ proof: String) -> Bool

    public enum Problem: Error, Equatable {
        case notArciva
        /// Something else has the address of the server at the moment.
        case otherServer
    }

    enum Answer: Equatable {
        /// With the public key of the server. An older version has none.
        case arciva(identity: String?)
        case redirect(String?)
    }

    let load: Load
    let isProof: IsProof

    /// `load` must not follow redirects by itself.
    public init(load: @escaping Load, isProof: @escaping IsProof) {
        self.load = load
        self.isProof = isProof
    }

    func ask(_ origin: String) async throws -> Answer {
        let nonce = ServerIdentity.nonce()
        guard let url = URL(string: "\(origin)/health?nonce=\(nonce)") else { throw Problem.notArciva }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.sayWhoAsks()
        let (data, answer) = try await load(request)
        if [301, 302, 303, 307, 308].contains(answer.statusCode) {
            return .redirect(answer.value(forHTTPHeaderField: "Location"))
        }
        let content = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        guard answer.statusCode == 200, content?["ok"] as? Bool == true else { throw Problem.notArciva }
        guard let identity = content?["identity"] as? String else { return .arciva(identity: nil) }
        guard isProof(identity, nonce, content?["proof"] as? String ?? "") else { throw Problem.otherServer }
        return .arciva(identity: identity)
    }
}

/// Has to be asked before the login goes to the server.
public final class ServerCheck: @unchecked Sendable {
    /// How long an answer counts while the device stays in the same network.
    private static let trusted: TimeInterval = 10 * 60

    private let origin: String
    private let question: ServerQuestion
    private let clock: () -> Date
    private let lock = NSLock()
    private var identity: String?
    private let onIdentity: (String) -> Void
    private var answeredAt: Date?
    private var running: (id: UUID, task: Task<Void, Error>)?

    /// Without an `identity`, the first answer brings it to `onIdentity`.
    public init(
        origin: String, identity: String?, question: ServerQuestion, clock: @escaping () -> Date = Date.init,
        onIdentity: @escaping (String) -> Void
    ) {
        self.origin = origin
        self.identity = identity
        self.question = question
        self.clock = clock
        self.onIdentity = onIdentity
    }

    /// Whether nothing has to be asked now. With HTTPS, certificates show who answers.
    public var isTrusted: Bool {
        origin.hasPrefix("https:") || lock.withLock { answeredAt.map { clock().timeIntervalSince($0) < Self.trusted } ?? false }
    }

    /// The device has moved to another network, or may have.
    public func forget() {
        lock.withLock {
            answeredAt = nil
            running = nil
        }
    }

    /// Throws `ServerQuestion.Problem.otherServer` if it is not the chosen one.
    public func check() async throws {
        if isTrusted { return }
        // Many requests at once wait for one answer.
        let task = lock.withLock { () -> Task<Void, Error> in
            if let running { return running.task }
            let id = UUID()
            let task = Task { try await self.ask(id) }
            running = (id, task)
            return task
        }
        try await task.value
    }

    private func ask(_ id: UUID) async throws {
        do {
            guard case .arciva(let found) = try await question.ask(origin) else { throw ServerQuestion.Problem.notArciva }
            let isNew = try lock.withLock { () -> Bool in
                if let identity, identity != found { throw ServerQuestion.Problem.otherServer }
                // Not if the network has changed since the question.
                if running?.id == id { answeredAt = clock() }
                defer { identity = found ?? identity }
                return identity == nil && found != nil
            }
            if isNew, let found { onIdentity(found) }
            end(id)
        } catch {
            end(id)
            throw error
        }
    }

    private func end(_ id: UUID) {
        lock.withLock { if running?.id == id { running = nil } }
    }
}
