import Foundation

/// An answer of the server that is kept on this device.
public struct StoredAnswer {
    public let type: String
    public let savedAt: Date
    public let content: Data
}

/// Keeps what the server answered, for times without a connection. Lists and pictures are kept
/// apart: pictures make place for newer ones, lists are small and stay.
public final class AnswerStore {
    public enum Kind: String { case list, picture }

    /// The first line of each file. The content follows.
    private struct Head: Codable {
        let path: String
        let type: String
        let savedAt: Date
    }

    private static let end = UInt8(ascii: "\n")
    private let folder: URL
    private let files = FileManager.default

    public init(_ folder: URL) {
        self.folder = folder
    }

    /// Each account of each server has a place of its own.
    public convenience init(_ folder: URL, owner: String) {
        self.init(folder.appendingPathComponent(Self.name(of: owner)))
    }

    private static func name(of path: String) -> String {
        var digest = Sha256()
        digest.update(Array(path.utf8)[...])
        return digest.finish()
    }

    private func place(_ kind: Kind, _ name: String) -> URL {
        folder.appendingPathComponent("\(kind.rawValue)/\(name.prefix(2))/\(name)")
    }

    public func has(_ kind: Kind, _ path: String) -> Bool {
        files.fileExists(atPath: place(kind, Self.name(of: path)).path)
    }

    public func find(_ kind: Kind, _ path: String) -> StoredAnswer? {
        let place = place(kind, Self.name(of: path))
        guard let (head, content) = read(place), head.path == path else { return nil }
        // So that `trim` knows what is still used.
        if kind == .picture { try? files.setAttributes([.modificationDate: Date()], ofItemAtPath: place.path) }
        return StoredAnswer(type: head.type, savedAt: head.savedAt, content: content)
    }

    private func read(_ place: URL) -> (Head, Data)? {
        guard
            let data = try? Data(contentsOf: place, options: .mappedIfSafe), let end = data.firstIndex(of: Self.end),
            let head = try? JSONDecoder().decode(Head.self, from: data[..<end])
        else { return nil }
        return (head, data[(end + 1)...])
    }

    /// Throws if there is no space. What was kept before stays then.
    public func keep(_ kind: Kind, _ path: String, type: String, _ content: Data, now: Date = Date()) throws {
        let place = place(kind, Self.name(of: path))
        try files.createDirectory(at: place.deletingLastPathComponent(), withIntermediateDirectories: true)
        var data = try JSONEncoder().encode(Head(path: path, type: type, savedAt: now))
        data.append(Self.end)
        data.append(content)
        try data.write(to: place, options: .atomic)
    }

    /// The paths of the lists that are kept.
    public func lists() -> [String] { all(.list).compactMap { read($0)?.0.path } }

    private func all(_ kind: Kind) -> [URL] {
        let keys: [URLResourceKey] = [.isRegularFileKey]
        let found = files.enumerator(at: folder.appendingPathComponent(kind.rawValue), includingPropertiesForKeys: keys)
        return (found?.compactMap { $0 as? URL } ?? []).filter { (try? $0.resourceValues(forKeys: Set(keys)).isRegularFile) == true }
    }

    // MARK: Projects that the user wants to have with them

    private func kept(_ project: String) -> URL {
        let safe = project.filter { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }
        return folder.appendingPathComponent("kept/project-\(safe)")
    }

    private func names(_ project: String) -> [String] {
        let text = try? String(contentsOf: kept(project), encoding: .utf8)
        return text?.split(separator: "\n").map(String.init) ?? []
    }

    public func keptProjects() -> [String] {
        let names = try? files.contentsOfDirectory(atPath: folder.appendingPathComponent("kept").path)
        return (names ?? []).filter { $0.hasPrefix("project-") }.map { String($0.dropFirst("project-".count)) }.sorted()
    }

    /// How many pictures of a project are wanted, and how many are here.
    public func keptPictures(_ project: String) -> (wanted: Int, here: Int) {
        let names = names(project)
        return (names.count, names.filter { files.fileExists(atPath: place(.picture, $0).path) }.count)
    }

    /// `trim` leaves these pictures alone.
    public func setKept(_ project: String, _ pictures: [String]?) throws {
        let place = kept(project)
        guard let pictures else {
            try? files.removeItem(at: place)
            return
        }
        try files.createDirectory(at: place.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data(pictures.map(Self.name).joined(separator: "\n").utf8).write(to: place, options: .atomic)
    }

    /// Removes the pictures that were not shown for the longest time.
    public func trim(to limit: Int) {
        let pictures = all(.picture).compactMap { place -> (place: URL, size: Int, used: Date)? in
            guard let values = try? files.attributesOfItem(atPath: place.path) else { return nil }
            return (place, values[.size] as? Int ?? 0, values[.modificationDate] as? Date ?? .distantPast)
        }
        var total = pictures.reduce(0) { $0 + $1.size }
        if total <= limit { return }
        let wanted = Set(keptProjects().flatMap(names))
        for picture in pictures.sorted(by: { $0.used < $1.used }) {
            if total <= limit { return }
            if wanted.contains(picture.place.lastPathComponent) { continue }
            if (try? files.removeItem(at: picture.place)) != nil { total -= picture.size }
        }
    }

    public func clear() { try? files.removeItem(at: folder) }
}
