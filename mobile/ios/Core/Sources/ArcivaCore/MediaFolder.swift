import Foundation

/// Which files are photos and videos, the same as `photoFiles.ts` in the interface.
public enum MediaKinds {
    private static let types = [
        "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp",
        "gif": "image/gif", "tif": "image/tiff", "tiff": "image/tiff", "heic": "image/heic",
        "heif": "image/heif", "hif": "image/heif", "avif": "image/avif", "dng": "image/x-adobe-dng",
        "cr2": "image/x-canon-cr2", "nef": "image/x-nikon-nef", "nrw": "image/x-nikon-nrw",
        "arw": "image/x-sony-arw", "raf": "image/x-fuji-raf", "orf": "image/x-olympus-orf",
        "rw2": "image/x-panasonic-rw2", "pef": "image/x-pentax-pef", "srw": "image/x-samsung-srw",
        "mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/quicktime", "3gp": "video/3gpp",
        "avi": "video/x-msvideo", "mkv": "video/x-matroska", "webm": "video/webm",
        "mpg": "video/mpeg", "mpeg": "video/mpeg", "mts": "video/mp2ts", "m2ts": "video/mp2ts",
        "wmv": "video/x-ms-wmv",
    ]
    private static let otherRaw: Set = [
        "3fr", "cr3", "crw", "dcr", "erf", "fff", "iiq", "kdc", "mef", "mos", "mrw", "ori", "raw", "rwl",
        "sr2", "srf", "x3f",
    ]

    /// The type of a photo or video. Nil for everything else on a card.
    public static func type(of name: String) -> String? {
        // macOS puts these next to the photos.
        if name.hasPrefix("._") { return nil }
        let ending = (name as NSString).pathExtension.lowercased()
        return types[ending] ?? (otherRaw.contains(ending) ? "image/x-raw" : nil)
    }
}

/// A photo or video in a folder: on a memory card, on a drive, or a copy of it.
public struct MediaFile: SourceFile {
    public let place: URL?
    public let name: String
    public let type: String
    public let folder: String?
    public let size: Int64
    public let modified: Date
    public let project: String?

    // Not the address: it can be another one when the card is put in again.
    public var key: String { [folder, name].compactMap { $0 }.joined(separator: "/") }
    public var version: String { "\(size)-\(Int(modified.timeIntervalSince1970))-\(project ?? "")" }

    public func copy(to other: URL) async throws {
        guard let place, (try? FileManager.default.copyItem(at: place, to: other)) != nil else { throw UnreadableFile() }
    }
}

public struct MediaFolder {
    public struct Gone: Error {}

    private static let keys: Set<URLResourceKey> = [.isRegularFileKey, .fileSizeKey, .contentModificationDateKey]
    private let folder: URL

    public init(_ folder: URL) {
        self.folder = folder
    }

    /// Photos and videos in all folders, in the order of their names.
    public func files(project: String? = nil) throws -> [MediaFile] {
        let manager = FileManager.default
        guard (try? folder.checkResourceIsReachable()) == true, let all = manager.enumerator(
            at: folder, includingPropertiesForKeys: Array(Self.keys), options: [.skipsHiddenFiles], errorHandler: { _, _ in true }
        ) else { throw Gone() }
        let depth = folder.standardizedFileURL.pathComponents.count
        var found: [MediaFile] = []
        for case let place as URL in all {
            guard
                let type = MediaKinds.type(of: place.lastPathComponent),
                let values = try? place.resourceValues(forKeys: Self.keys), values.isRegularFile == true,
                let size = values.fileSize, size > 0
            else { continue }
            let path = place.standardizedFileURL.pathComponents.dropFirst(depth).dropLast()
            found.append(MediaFile(
                place: place, name: place.lastPathComponent, type: type,
                folder: path.isEmpty ? nil : path.joined(separator: "/"), size: Int64(size),
                modified: values.contentModificationDate ?? .distantPast, project: project
            ))
        }
        return found.sorted { $0.key < $1.key }
    }

    public struct NoSpace: Error {
        public init() {}
    }

    /// Copies a file into this folder, and compares the copy with the original. Throws an
    /// `UnreadableFile`, or `NoSpace` if it cannot be written.
    public func keep(_ file: MediaFile) throws {
        guard let source = file.place else { throw UnreadableFile() }
        let manager = FileManager.default
        let target = file.key.split(separator: "/").reduce(folder) { $0.appendingPathComponent(String($1)) }
        // It was compared before it got this name.
        if let size = (try? manager.attributesOfItem(atPath: target.path))?[.size] as? Int, size == file.size { return }
        // Hidden, so that nobody takes half a file for a photo.
        let partial = folder.appendingPathComponent(".partial-\(UUID().uuidString)")
        defer { try? manager.removeItem(at: partial) }
        guard
            (try? manager.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)) != nil,
            manager.createFile(atPath: partial.path, contents: nil), let out = try? FileHandle(forWritingTo: partial)
        else { throw NoSpace() }
        defer { try? out.close() }
        let original = try Sender.checksum(of: source) { bytes in
            do { try out.write(contentsOf: Data(bytes)) } catch { throw NoSpace() }
        }
        do { try out.synchronize() } catch { throw NoSpace() }
        guard try Sender.checksum(of: partial) == original else { throw UnreadableFile() }
        try? manager.setAttributes([.modificationDate: file.modified], ofItemAtPath: partial.path)
        try? manager.removeItem(at: target)
        do { try manager.moveItem(at: partial, to: target) } catch { throw NoSpace() }
    }
}
