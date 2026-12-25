import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// A file of this device, wherever it is.
public protocol SourceFile {
    /// Names the file on this device.
    var key: String { get }
    /// Changes with the content of the file.
    var version: String { get }
    var name: String { get }
    var type: String { get }
    var folder: String? { get }
    /// The project that the user has chosen for it.
    var project: String? { get }
    /// Where it is, if it can be read there directly.
    var place: URL? { get }

    /// Throws an `UnreadableFile` if other files can go on. Everything else ends the run.
    func copy(to place: URL) async throws
}

public extension SourceFile {
    var project: String? { nil }
    var place: URL? { nil }
}

public struct UnreadableFile: Error {
    public init() {}
}

public struct Checksum: Equatable {
    public let sha256: String
    public let size: Int64

    public init(sha256: String, size: Int64) {
        self.sha256 = sha256
        self.size = size
    }
}

/// What this device knows about its files, so that nothing is read or sent twice.
public protocol SentLog: AnyObject {
    func checksum(_ file: SourceFile) -> Checksum?
    func keep(_ checksum: Checksum, of file: SourceFile)
    func upload(_ file: SourceFile) -> OpenUpload?
    func keep(_ upload: OpenUpload, of file: SourceFile)

    /// The server has the file, or the user has deleted it there.
    func finish(_ file: SourceFile)
    func fail(_ file: SourceFile, _ reason: String)
}

/// Brings files to the server that it does not know yet. The same rules as in the app for Android.
public final class Sender {
    private struct Waiting {
        let file: SourceFile
        let checksum: Checksum
        /// A copy of the file, if there is one already.
        let copy: URL?
    }

    /// Too large, of an unknown kind, or changed while it was sent.
    private static let faultsOfTheFile: Set<Int> = [400, 409, 413, 415, 422]
    private static let mostFiles = 50
    private static let mostBytes: Int64 = 300_000_000
    private static let partBytes = 8_000_000

    private let api: ArcivaApi
    private let log: SentLog
    private let folder: URL
    private let onProgress: (SourceFile, _ sent: Int64, _ size: Int64) -> Void
    private let onFinished: (SourceFile, _ reason: String?) async throws -> Void

    /// `folder` is for copies that are there only for a moment. Whatever is in it gets deleted.
    /// `onFinished` learns that the server has the file, or the reason why it does not get it.
    public init(
        api: ArcivaApi, log: SentLog, folder: URL,
        onProgress: @escaping (SourceFile, _ sent: Int64, _ size: Int64) -> Void = { _, _, _ in },
        onFinished: @escaping (SourceFile, _ reason: String?) async throws -> Void = { _, _ in }
    ) {
        self.api = api
        self.log = log
        self.folder = folder
        self.onProgress = onProgress
        self.onFinished = onFinished
    }

    /// Ends early with an error if the connection breaks, if nobody is logged in, or if the task
    /// was cancelled. The next call goes on from there.
    public func send(_ files: some Sequence<SourceFile>) async throws {
        try? FileManager.default.removeItem(at: folder)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }

        var batch: [Waiting] = []
        for file in files {
            try Task.checkCancellation()
            try await attempt(file) { batch.append(try await prepare(file)) }
            let bytes = batch.reduce(0) { $0 + $1.checksum.size }
            if batch.count >= Self.mostFiles || bytes >= Self.mostBytes {
                try await send(batch: batch)
                batch = []
            }
        }
        try await send(batch: batch)
    }

    private func send(batch: [Waiting]) async throws {
        let states = try await api.check(Array(Set(batch.map(\.checksum.sha256))))
        for waiting in batch {
            try Task.checkCancellation()
            // Only new files. The others are there, or the user has deleted them on purpose.
            // For a project, it is an import that somebody has asked for.
            if states[waiting.checksum.sha256] == "new" || waiting.file.project != nil {
                try await attempt(waiting.file) { try await upload(waiting) }
            } else {
                try await finish(waiting.file)
            }
            if let copy = waiting.copy { try? FileManager.default.removeItem(at: copy) }
        }
    }

    /// What is wrong with one file does not stop the others.
    private func attempt(_ file: SourceFile, _ action: () async throws -> Void) async throws {
        do {
            try await action()
        } catch is UnreadableFile {
            try await fail(file, "The file cannot be read.")
        } catch let error as ApiError where Self.faultsOfTheFile.contains(error.status) {
            try await fail(file, error.text)
        }
    }

    private func finish(_ file: SourceFile) async throws {
        log.finish(file)
        try await onFinished(file, nil)
    }

    private func fail(_ file: SourceFile, _ reason: String) async throws {
        log.fail(file, reason)
        try await onFinished(file, reason)
    }

    private func prepare(_ file: SourceFile) async throws -> Waiting {
        if let checksum = log.checksum(file) { return Waiting(file: file, checksum: checksum, copy: nil) }
        if let place = file.place {
            let checksum = try Self.checksum(of: place)
            log.keep(checksum, of: file)
            return Waiting(file: file, checksum: checksum, copy: nil)
        }
        // The photo may come from iCloud. With a copy, it does so only once.
        let copy = try await copy(of: file)
        let checksum = try Self.checksum(of: copy)
        log.keep(checksum, of: file)
        return Waiting(file: file, checksum: checksum, copy: copy)
    }

    private func copy(of file: SourceFile) async throws -> URL {
        let place = folder.appendingPathComponent(UUID().uuidString)
        try await file.copy(to: place)
        return place
    }

    static func checksum(of place: URL, onRead: (ArraySlice<UInt8>) throws -> Void = { _ in }) throws -> Checksum {
        guard let stream = InputStream(url: place) else { throw UnreadableFile() }
        stream.open()
        defer { stream.close() }
        var digest = Sha256(), size: Int64 = 0
        var buffer = [UInt8](repeating: 0, count: 256 * 1024)
        while true {
            try Task.checkCancellation()
            let length = stream.read(&buffer, maxLength: buffer.count)
            if length < 0 { throw UnreadableFile() }
            if length == 0 { break }
            digest.update(buffer[..<length])
            try onRead(buffer[..<length])
            size += Int64(length)
        }
        return Checksum(sha256: digest.finish(), size: size)
    }

    private func upload(_ waiting: Waiting) async throws {
        let file = waiting.file
        var upload = log.upload(file)
        var received: Int64 = 0, complete = false
        if let known = upload {
            do {
                let state = try await api.received(known)
                (received, complete) = (state.received, state.complete)
            } catch let error as ApiError where [403, 404].contains(error.status) {
                // Too old, or it was finished and only the answer got lost.
                upload = nil
            }
        }
        let current: OpenUpload
        if let upload {
            current = upload
        } else {
            current = try await begin(waiting)
            log.keep(current, of: file)
            complete = current.known
        }
        if !complete { try await sendRest(waiting, current, from: received) }
        try await api.complete(current)
        try await finish(file)
    }

    private func begin(_ waiting: Waiting) async throws -> OpenUpload {
        let file = waiting.file
        func begin(_ project: String?) async throws -> OpenUpload {
            try await api.begin(
                name: file.name, type: file.type, folder: file.folder,
                size: waiting.checksum.size, sha256: waiting.checksum.sha256, project: project
            )
        }
        do {
            return try await begin(file.project)
        } catch let error as ApiError where error.status == 404 && file.project != nil {
            // Somebody has deleted the project. The photo is safe in the library.
            return try await begin(nil)
        }
    }

    private func sendRest(_ waiting: Waiting, _ upload: OpenUpload, from offset: Int64) async throws {
        let place: URL
        if let there = waiting.copy ?? waiting.file.place { place = there } else { place = try await copy(of: waiting.file) }
        defer { if place != waiting.file.place { try? FileManager.default.removeItem(at: place) } }
        guard let handle = try? FileHandle(forReadingFrom: place), (try? handle.seek(toOffset: UInt64(offset))) != nil else {
            throw UnreadableFile()
        }
        defer { try? handle.close() }
        var sent = offset
        onProgress(waiting.file, sent, waiting.checksum.size)
        while sent < waiting.checksum.size {
            try Task.checkCancellation()
            guard let part = try? handle.read(upToCount: Self.partBytes), !part.isEmpty else { throw UnreadableFile() }
            do {
                try await api.send(upload, part, offset: sent)
            } catch let error as ApiError where error.status == 409 {
                // The server was still busy with what arrived before a break. The next run asks it
                // again how much it has. The file has no fault.
                throw URLError(.networkConnectionLost)
            }
            sent += Int64(part.count)
            onProgress(waiting.file, sent, waiting.checksum.size)
        }
    }
}
