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

    private static let mostRedirects = 3
    private let load: (URLRequest) async throws -> (Data, HTTPURLResponse)

    /// `load` must not follow redirects by itself.
    public init(load: @escaping (URLRequest) async throws -> (Data, HTTPURLResponse)) {
        self.load = load
    }

    /// The origin that answered, after redirects. Throws a `Problem`.
    public func find(_ input: String) async throws -> String {
        let candidates = ServerAddress.candidates(input)
        if candidates.isEmpty { throw Problem.noAddress }
        var problems: [Problem] = []
        for candidate in candidates {
            do {
                return try await follow(candidate)
            } catch let problem as Problem {
                problems.append(problem)
            } catch {
                problems.append(Self.isAboutTrust(error) ? .untrusted : .noAnswer)
            }
        }
        if problems.contains(.notArciva) { throw Problem.notArciva }
        // Without HTTPS there is no answer to HTTPS either, so this says more only if it was asked for.
        throw problems.allSatisfy { $0 == .untrusted } ? Problem.untrusted : Problem.noAnswer
    }

    private func follow(_ origin: String) async throws -> String {
        var current = origin
        for _ in 0...Self.mostRedirects {
            guard let url = URL(string: "\(current)/health") else { throw Problem.noAddress }
            let (data, answer) = try await load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8))
            if [301, 302, 303, 307, 308].contains(answer.statusCode) {
                guard
                    let place = answer.value(forHTTPHeaderField: "Location"),
                    let target = URL(string: place, relativeTo: url)?.absoluteString,
                    let next = ServerAddress.origin(target), next != current,
                    next.hasPrefix("https:") || current.hasPrefix("http:")
                else { throw Problem.notArciva }
                current = next
                continue
            }
            let content = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
            guard answer.statusCode == 200, content?["ok"] as? Bool == true else { throw Problem.notArciva }
            return current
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
