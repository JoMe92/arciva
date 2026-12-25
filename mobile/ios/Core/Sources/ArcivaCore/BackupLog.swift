import Foundation

/// Keeps what the server has of each file, so that a run looks only at what is new.
///
/// Each change adds a line to a file, and the last line about a file counts. So nothing is lost
/// if iOS ends the app in the middle of a run.
public final class BackupLog: SentLog, @unchecked Sendable {
    /// A photo can have a RAW file as well. Its key is the one of the main file with this ending.
    private static let raw = "#raw"
    public static func rawKey(of key: String) -> String { key + raw }

    public enum State: String, Codable { case open, done, failed }

    public struct Entry: Codable, Equatable {
        let file: String
        public let version: String
        public var state = State.open
        public var name: String?
        public var sha256: String?
        public var size: Int64?
        public var reason: String?
        var upload: OpenUpload?
        /// What the file became on the server.
        var assetId: String?
    }

    private let place: URL
    private let lock = NSLock()
    private var known: [String: Entry] = [:]
    private var handle: FileHandle?

    /// Each account of each server has its own.
    public init(folder: URL, account: String) throws {
        var digest = Sha256()
        digest.update(Array(account.utf8)[...])
        place = folder.appendingPathComponent("backup-\(digest.finish().prefix(32)).jsonl")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let lines = (try? Data(contentsOf: place))?.split(separator: UInt8(ascii: "\n")) ?? []
        let decoder = JSONDecoder()
        for line in lines {
            // The last one is broken if the app ended while it wrote.
            guard let entry = try? decoder.decode(Entry.self, from: line) else { continue }
            known[entry.file] = entry
        }
        try rewrite()
    }

    deinit { try? handle?.close() }

    /// All files that were looked at, by their key.
    public var entries: [String: Entry] { lock.withLock { known } }

    /// The key and the version of the file that became this photo on the server.
    public func file(ofAsset id: String) -> (key: String, version: String)? {
        lock.withLock { known.values.first { $0.assetId == id && $0.state == .done } }.map { ($0.file, $0.version) }
    }

    /// Tries files again that did not work. With a RAW file, the main file waits again as well:
    /// it stands for the whole photo, and this run may end before it gets there.
    public func forgetFailures() throws {
        try lock.withLock {
            for file in known.filter({ $0.value.state == .failed }).keys {
                known[file] = nil
                if file.hasSuffix(Self.raw) { known[String(file.dropLast(Self.raw.count))]?.state = .open }
            }
            try rewrite()
        }
    }

    public func checksum(_ file: SourceFile) -> Checksum? {
        guard let entry = entry(file), let sha256 = entry.sha256, let size = entry.size else { return nil }
        return Checksum(sha256: sha256, size: size)
    }

    public func keep(_ checksum: Checksum, of file: SourceFile) {
        // An older version of the file is of no use any more.
        var entry = Entry(file: file.key, version: file.version, name: file.name)
        entry.sha256 = checksum.sha256
        entry.size = checksum.size
        write(entry)
    }

    public func upload(_ file: SourceFile) -> OpenUpload? { entry(file)?.upload }

    public func keep(_ upload: OpenUpload, of file: SourceFile) {
        change(file) {
            $0.upload = upload
            $0.assetId = upload.assetId
        }
    }

    public func finish(_ file: SourceFile) {
        change(file) {
            $0.state = .done
            $0.upload = nil
        }
    }

    public func fail(_ file: SourceFile, _ reason: String) {
        write(Entry(file: file.key, version: file.version, state: .failed, name: file.name, reason: reason))
    }

    private func entry(_ file: SourceFile) -> Entry? {
        lock.withLock { known[file.key].flatMap { $0.version == file.version ? $0 : nil } }
    }

    private func change(_ file: SourceFile, _ change: (inout Entry) -> Void) {
        guard var entry = entry(file) else { return }
        change(&entry)
        write(entry)
    }

    private func write(_ entry: Entry) {
        lock.withLock {
            known[entry.file] = entry
            guard var line = try? JSONEncoder().encode(entry) else { return }
            line.append(UInt8(ascii: "\n"))
            // If the device is full, the next run looks at the file again.
            try? handle?.write(contentsOf: line)
        }
    }

    /// Only the last line about each file.
    private func rewrite() throws {
        var lines = Data()
        let encoder = JSONEncoder()
        for entry in known.values {
            lines.append(try encoder.encode(entry))
            lines.append(UInt8(ascii: "\n"))
        }
        try lines.write(to: place, options: .atomic)
        try? handle?.close()
        handle = try FileHandle(forWritingTo: place)
        try handle?.seekToEnd()
    }
}
