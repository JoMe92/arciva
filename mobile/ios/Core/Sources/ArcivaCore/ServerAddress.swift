import Foundation

/// What a user types as the address of a server. The same rules as in the app for Android.
public enum ServerAddress {
    private static let localNames = [".local", ".lan", ".home", ".internal", ".home.arpa", ".fritz.box"]

    /// The origins to try, the best first. HTTP only if the user typed it or if the server is in
    /// the home network: elsewhere somebody could pretend to be the server and get the password.
    public static func candidates(_ input: String) -> [String] {
        let address = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if address.contains("://") { return [origin(address)].compactMap { $0 } }
        guard let https = origin("https://\(address)") else { return [] }
        guard let http = origin("http://\(address)"), let host = host(of: http), isLocal(host) else {
            return [https]
        }
        return [https, http]
    }

    /// Scheme, host and port, written the way a browser writes them. Nil if it is no web address.
    public static func origin(_ url: String) -> String? {
        guard
            let parts = URLComponents(string: url), let scheme = parts.scheme?.lowercased(),
            scheme == "http" || scheme == "https", parts.user == nil,
            let host = parts.host?.lowercased(), !host.isEmpty, !host.contains(" ")
        else { return nil }
        let written = host.contains(":") && !host.hasPrefix("[") ? "[\(host)]" : host
        let usual = scheme == "https" ? 443 : 80
        guard let port = parts.port, port != usual else { return "\(scheme)://\(written)" }
        return "\(scheme)://\(written):\(port)"
    }

    static func host(of origin: String) -> String? {
        URLComponents(string: origin)?.host
    }

    public static func isLocal(_ name: String) -> Bool {
        let host = name.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        if host.contains(":") {
            return host == "::1" || ["fc", "fd", "fe8", "fe9", "fea", "feb"].contains(where: host.hasPrefix)
        }
        let texts = host.split(separator: ".", omittingEmptySubsequences: false)
        let numbers = texts.compactMap { UInt8($0) }
        if texts.count == 4, numbers.count == 4 {
            switch (numbers[0], numbers[1]) {
            case (10, _), (127, _), (172, 16...31), (192, 168): return true
            // Used by private networks such as Tailscale.
            case (100, 64...127): return true
            default: return false
            }
        }
        return !host.contains(".") || localNames.contains(where: host.hasSuffix)
    }
}
