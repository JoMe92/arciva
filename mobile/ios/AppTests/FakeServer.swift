import Foundation
import Network

/// Answers like Arciva, and remembers what it got.
final class FakeServer {
    struct Request {
        let method: String
        let path: String
        let headers: [String: String]
        let body: Data
    }

    struct Answer {
        var status = 200
        var headers: [String: String] = ["Content-Type": "application/json"]
        var body = Data("{}".utf8)
    }

    private let listener: NWListener
    private let queue = DispatchQueue(label: "server")
    private var got: [Request] = []
    var answer: (Request) -> Answer = { _ in Answer(status: 404) }

    init() throws {
        listener = try NWListener(using: .tcp, on: .any)
        let ready = DispatchSemaphore(value: 0)
        listener.stateUpdateHandler = { if case .ready = $0 { ready.signal() } }
        listener.newConnectionHandler = { [weak self] connection in
            guard let self else { return }
            connection.start(queue: queue)
            read(connection, Data())
        }
        listener.start(queue: queue)
        _ = ready.wait(timeout: .now() + 10)
    }

    var origin: String { "http://127.0.0.1:\(listener.port!.rawValue)" }
    var requests: [Request] { queue.sync { got } }
    func stop() { listener.cancel() }

    private func read(_ connection: NWConnection, _ known: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { [weak self] data, _, isComplete, error in
            guard let self else { return }
            let all = known + (data ?? Data())
            if let request = Self.parse(all) {
                got.append(request)
                send(answer(request), to: connection)
            } else if !isComplete, error == nil {
                read(connection, all)
            } else {
                connection.cancel()
            }
        }
    }

    /// Nil until everything has arrived.
    private static func parse(_ data: Data) -> Request? {
        guard let end = data.range(of: Data("\r\n\r\n".utf8)) else { return nil }
        let lines = String(decoding: data[..<end.lowerBound], as: UTF8.self).components(separatedBy: "\r\n")
        let first = lines[0].split(separator: " ")
        var headers: [String: String] = [:]
        for line in lines.dropFirst() {
            let parts = line.split(separator: ":", maxSplits: 1)
            if parts.count == 2 { headers[parts[0].lowercased()] = parts[1].trimmingCharacters(in: .whitespaces) }
        }
        let body = data[end.upperBound...]
        guard first.count > 1, body.count >= Int(headers["content-length"] ?? "0") ?? 0 else { return nil }
        return Request(method: String(first[0]), path: String(first[1]), headers: headers, body: Data(body))
    }

    private func send(_ answer: Answer, to connection: NWConnection) {
        var head = "HTTP/1.1 \(answer.status) Status\r\nConnection: close\r\nContent-Length: \(answer.body.count)\r\n"
        for (name, value) in answer.headers { head += "\(name): \(value)\r\n" }
        connection.send(content: Data((head + "\r\n").utf8) + answer.body, completion: .contentProcessed { _ in connection.cancel() })
    }
}
