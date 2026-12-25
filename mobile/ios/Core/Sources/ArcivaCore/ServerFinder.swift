import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Looks for Arciva at the address that a user has typed.
public struct ServerFinder {
    public enum Problem: Error, Equatable {
        case noAddress, notArciva, untrusted, noAnswer

        public var text: String {
            switch self {
            case .noAddress: return "This is no address of a server."
            case .notArciva: return "There is a server, but no Arciva at this address."
            case .untrusted: return "The certificate of this server is not trusted. Install it on this device first."
            case .noAnswer: return "No server answers at this address. Is this device in the same network?"
            }
        }
    }

    /// Where Arciva answered, and the public key it has shown to be its own.
    public struct Found: Equatable {
        public let origin: String
        public let identity: String?
    }

    private static let mostRedirects = 3
    private let question: ServerQuestion

    public init(_ question: ServerQuestion) {
        self.question = question
    }

    /// The origin is the one after redirects. Throws a `Problem`.
    public func find(_ input: String) async throws -> Found {
        let candidates = ServerAddress.candidates(input)
        if candidates.isEmpty { throw Problem.noAddress }
        var problems: [Problem] = []
        for candidate in candidates {
            do {
                return try await follow(candidate)
            } catch let problem as Problem {
                problems.append(problem)
            } catch is ServerQuestion.Problem {
                problems.append(.notArciva)
            } catch {
                problems.append(Self.isAboutTrust(error) ? .untrusted : .noAnswer)
            }
        }
        if problems.contains(.notArciva) { throw Problem.notArciva }
        // Without HTTPS there is no answer to HTTPS either, so this says more only if it was asked for.
        throw problems.allSatisfy { $0 == .untrusted } ? Problem.untrusted : Problem.noAnswer
    }

    private func follow(_ origin: String) async throws -> Found {
        var current = origin
        for _ in 0...Self.mostRedirects {
            switch try await question.ask(current) {
            case .arciva(let identity):
                return Found(origin: current, identity: identity)
            case .redirect(let place):
                guard
                    let place, let target = URL(string: place, relativeTo: URL(string: "\(current)/health"))?.absoluteString,
                    let next = ServerAddress.origin(target), next != current,
                    next.hasPrefix("https:") || current.hasPrefix("http:")
                else { throw Problem.notArciva }
                current = next
            }
        }
        throw Problem.notArciva
    }

    private static func isAboutTrust(_ error: Error) -> Bool {
        let codes: [URLError.Code] = [
            .serverCertificateUntrusted, .serverCertificateHasBadDate, .serverCertificateHasUnknownRoot,
            .serverCertificateNotYetValid, .secureConnectionFailed,
        ]
        return (error as? URLError).map { codes.contains($0.code) } ?? false
    }
}
