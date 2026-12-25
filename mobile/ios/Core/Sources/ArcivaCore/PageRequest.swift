import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// What the interface asks for. It has an address of its own, because iOS does not let an app
/// answer for the address of the server. So the app passes requests on to the server.
public enum PageRequest: Equatable {
    /// A file of the interface, in the app.
    case file(String)
    /// The server has to answer.
    case server(String)
    /// A photo of this device, not larger than this.
    case phone(String, size: Int)
    /// The file from which this photo of the server was made, with at most so many pixels.
    case original(asset: String, pixels: Int)
    case unknown

    /// The address of the interface. The frontend knows the second name, see `native.ts`.
    public static let scheme = "arciva"
    public static let connected = "arciva://server"
    public static let withoutServer = "arciva://arciva.invalid"
    private static let phone = "/_phone/"
    private static let large = 2048
    private static let mostPixels = 24_000_000

    public static func isForServer(_ path: String) -> Bool {
        path.hasPrefix("/v1/") || path.hasPrefix("/auth/") || path == "/health"
    }

    public init(_ url: URL) {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false), parts.scheme == Self.scheme else {
            self = .unknown
            return
        }
        let path = parts.path.isEmpty ? "/" : parts.path
        if Self.isForServer(path) {
            // As it was written: a slash in a name must stay what it is.
            self = .server(parts.percentEncodedPath + (parts.percentEncodedQuery.map { "?\($0)" } ?? ""))
            return
        }
        if path.hasPrefix(Self.phone) {
            let id = path.dropFirst(Self.phone.count)
            let number = { (name: String) in parts.queryItems?.first { $0.name == name }?.value.flatMap(Int.init) }
            let size = number("size")
            let isKnown = !id.isEmpty && id.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "/") }
            if isKnown, id.hasPrefix("original/") {
                let pixels = min(max(number("pixels") ?? Self.mostPixels, 1), Self.mostPixels)
                self = .original(asset: String(id.dropFirst("original/".count)), pixels: pixels)
                return
            }
            self = isKnown ? .phone(String(id), size: min(max(size ?? Self.large, 64), Self.large)) : .unknown
            return
        }
        let names = path.split(separator: "/")
        if names.contains("..") {
            self = .unknown
        } else if let last = names.last, last.contains(".") {
            self = .file(names.joined(separator: "/"))
        } else {
            // A page inside the app.
            self = .file("index.html")
        }
    }

    /// The request for the server, as a browser would send it.
    public static func forServer(_ request: URLRequest, origin: String) -> URLRequest? {
        guard let url = request.url, case .server(let path) = PageRequest(url),
              let target = URL(string: origin + path)
        else { return nil }
        var sent = URLRequest(url: target, cachePolicy: request.cachePolicy, timeoutInterval: 120)
        sent.httpMethod = request.httpMethod
        for (name, value) in request.allHTTPHeaderFields ?? [:] {
            // They have the address of the interface, which the server must not trust.
            if ["origin", "referer", "cookie", "host"].contains(name.lowercased()) { continue }
            sent.setValue(value, forHTTPHeaderField: name)
        }
        if !["GET", "HEAD"].contains(request.httpMethod ?? "GET") {
            sent.setValue(origin, forHTTPHeaderField: "Origin")
        }
        sent.sayWhoAsks()
        sent.httpBody = request.httpBody
        return sent
    }

    /// What the interface may see of an answer.
    public static func headers(of answer: HTTPURLResponse) -> [String: String] {
        var kept: [String: String] = [:]
        for (name, value) in answer.allHeaderFields {
            kept["\(name)".lowercased()] = "\(value)"
        }
        // The login stays in the app.
        kept["set-cookie"] = nil
        // The rules are for the address of the server. The app has only its own scripts.
        for name in ["content-security-policy", "strict-transport-security", "cross-origin-opener-policy"] {
            kept[name] = nil
        }
        // The content arrives unpacked.
        if kept.removeValue(forKey: "content-encoding") != nil { kept["content-length"] = nil }
        return kept
    }

    /// The server sends such rules with its pages, but this page comes from the app. So nobody can
    /// smuggle in a script. The app for Android has the same rules in `build.gradle.kts`.
    public static func withRules(_ page: Data) -> Data {
        let rules = "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; "
            + "object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'"
        let head = "<head>"
        return Data(String(decoding: page, as: UTF8.self).replacingOccurrences(
            of: head, with: "\(head)<meta http-equiv=\"Content-Security-Policy\" content=\"\(rules)\">"
        ).utf8)
    }

    public static func type(ofFile path: String) -> String {
        let types = [
            "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
            "json": "application/json", "webmanifest": "application/manifest+json", "wasm": "application/wasm",
            "svg": "image/svg+xml", "png": "image/png", "webp": "image/webp", "jpg": "image/jpeg", "ico": "image/x-icon",
            "woff2": "font/woff2", "ttf": "font/ttf", "txt": "text/plain; charset=utf-8",
        ]
        return types[(path as NSString).pathExtension.lowercased()] ?? "application/octet-stream"
    }
}
