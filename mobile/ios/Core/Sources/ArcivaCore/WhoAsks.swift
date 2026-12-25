import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

extension URLRequest {
    /// Tells the server that the app asks and not a website, which could have its own name lead to a
    /// server at home. Browsers let no page send a name with `Sec-`.
    mutating func sayWhoAsks() { setValue("ios", forHTTPHeaderField: "Sec-Arciva-Client") }
}
