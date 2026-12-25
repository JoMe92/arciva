import ArcivaCore
import Photos
import UIKit
import UniformTypeIdentifiers

/// A photo or film in the library of this device.
struct PhonePhoto {
    let asset: PHAsset

    var key: String { asset.localIdentifier }
    /// Some photos of a camera have a RAW file as well.
    var rawKey: String { BackupLog.rawKey(of: key) }
    var version: String { String(Int(asset.modificationDate?.timeIntervalSince1970 ?? 0)) }
    /// In milliseconds.
    var taken: Double { ((asset.creationDate ?? .distantPast).timeIntervalSince1970 * 1_000).rounded() }
    var isFilm: Bool { asset.mediaType == .video }

    /// The server gets the picture as it was taken. It has no place for the film of a Live Photo,
    /// or for what the user has changed in the app of Apple. Of a burst, it has only one picture.
    var isWholeOnServer: Bool {
        !asset.mediaSubtypes.contains(.photoLive) && !asset.hasAdjustments && asset.burstIdentifier == nil
    }

    /// The main file is the last one: if the server has it, it has all.
    var files: [PhoneFile] {
        let resources = PHAssetResource.assetResources(for: asset)
        let raw = resources.first { $0.type == .alternatePhoto }.map { PhoneFile(key: rawKey, photo: self, resource: $0) }
        let main = PhoneFile(key: key, photo: self, resource: resources.first { $0.type == (isFilm ? .video : .photo) })
        return [raw, main].compactMap { $0 }
    }
}

struct NoSpace: Error {}

struct PhoneFile: SourceFile {
    let key: String
    let photo: PhonePhoto
    let resource: PHAssetResource?

    var version: String { photo.version }
    var name: String { resource?.originalFilename ?? (photo.isFilm ? "Video" : "Photo") }
    var folder: String? { UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone" }
    var type: String {
        resource.flatMap { UTType($0.uniformTypeIdentifier)?.preferredMIMEType } ?? (photo.isFilm ? "video/quicktime" : "image/jpeg")
    }

    func copy(to place: URL) async throws {
        guard let resource else { throw UnreadableFile() }
        let options = PHAssetResourceRequestOptions()
        // iCloud may have the only copy in full size.
        options.isNetworkAccessAllowed = true
        do {
            try await PHAssetResourceManager.default().writeData(for: resource, toFile: place, options: options)
        } catch {
            if Self.freeBytes < 200_000_000 { throw NoSpace() }
            switch (error as? PHPhotosError)?.code {
            case .networkError, .networkAccessRequired: throw URLError(.notConnectedToInternet)
            default: throw error is URLError ? error : UnreadableFile()
            }
        }
    }

    private static var freeBytes: Int64 {
        let folder = FileManager.default.temporaryDirectory
        let values = try? folder.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        return values?.volumeAvailableCapacityForImportantUsage ?? .max
    }
}

/// The photos of this device.
final class PhoneLibrary: NSObject, PHPhotoLibraryChangeObserver {
    struct Album {
        let id: String
        let name: String
        let count: Int
    }

    static let shared = PhoneLibrary()
    /// The ID of the album with everything.
    static let everything = "all"

    private let lock = NSLock()
    private var known: (albums: Set<String>, photos: [PhonePhoto])?
    private var isWatching = false
    private var onChange: () -> Void = {}

    static var isPermitted: Bool { PHPhotoLibrary.authorizationStatus(for: .readWrite) == .authorized }

    /// Does nothing without the permission, because iOS would ask for it.
    func watch(_ onChange: @escaping () -> Void) {
        guard Self.isPermitted, !isWatching else { return }
        isWatching = true
        self.onChange = onChange
        PHPhotoLibrary.shared().register(self)
    }

    func photoLibraryDidChange(_ change: PHChange) {
        forget()
        onChange()
    }

    func forget() { lock.withLock { known = nil } }

    func albums() -> [Album] {
        let all = PHAsset.fetchAssets(with: Self.newestFirst).count
        var albums = [Album(id: Self.everything, name: "All photos and videos", count: all)]
        PHAssetCollection.fetchAssetCollections(with: .album, subtype: .albumRegular, options: nil)
            .enumerateObjects { album, _, _ in
                let count = PHAsset.fetchAssets(in: album, options: nil).count
                albums.append(Album(id: album.localIdentifier, name: album.localizedTitle ?? "Album", count: count))
            }
        return albums
    }

    /// The photos of these albums, the newest first. May take a second.
    func photos(in albums: Set<String>?) -> [PhonePhoto] {
        let albums = albums ?? [Self.everything]
        if let known = lock.withLock({ known }), known.albums == albums { return known.photos }
        var photos: [PhonePhoto] = []
        if albums.contains(Self.everything) {
            PHAsset.fetchAssets(with: Self.newestFirst).enumerateObjects { asset, _, _ in photos.append(PhonePhoto(asset: asset)) }
        } else {
            var seen = Set<String>()
            PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: Array(albums), options: nil)
                .enumerateObjects { album, _, _ in
                    PHAsset.fetchAssets(in: album, options: Self.newestFirst).enumerateObjects { asset, _, _ in
                        if seen.insert(asset.localIdentifier).inserted { photos.append(PhonePhoto(asset: asset)) }
                    }
                }
            photos.sort { $0.taken > $1.taken }
        }
        lock.withLock { known = (albums, photos) }
        return photos
    }

    static func photo(_ id: String) -> PhonePhoto? {
        PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject.map(PhonePhoto.init)
    }

    private static var newestFirst: PHFetchOptions {
        let options = PHFetchOptions()
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        // Not what others share in iCloud.
        options.includeAssetSourceTypes = [.typeUserLibrary]
        return options
    }
}

/// How far a photo is, from the log of the backup.
enum BackupState {
    case waiting, done
    case failed(String)

    init(_ photo: PhonePhoto, _ entries: [String: BackupLog.Entry]) {
        let current = { (key: String) in entries[key].flatMap { $0.version == photo.version ? $0 : nil } }
        guard let main = current(photo.key), main.state != .open else {
            self = .waiting
            return
        }
        let failed = [main, current(photo.rawKey)].compactMap { $0 }.first { $0.state == .failed }
        self = failed.map { .failed($0.reason ?? "It could not be sent.") } ?? .done
    }

    var isWaiting: Bool { if case .waiting = self { return true } else { return false } }
    var isDone: Bool { if case .done = self { return true } else { return false } }
    var problem: String? { if case .failed(let reason) = self { return reason } else { return nil } }
}
