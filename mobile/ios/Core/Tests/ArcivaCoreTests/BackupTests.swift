import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import XCTest
@testable import ArcivaCore

private func sha(_ bytes: Data) -> String {
    var digest = Sha256()
    digest.update(Array(bytes)[...])
    return digest.finish()
}

private final class Photo: SourceFile {
    let key: String, name: String, bytes: Data, broken: Bool
    var version = "1"
    let type = "image/jpeg"
    let folder: String? = "iPhone"
    var copies = 0

    init(_ name: String, _ bytes: Data, broken: Bool = false) {
        (key, self.name, self.bytes, self.broken) = (name, name, bytes, broken)
    }

    func copy(to place: URL) async throws {
        if broken { throw UnreadableFile() }
        copies += 1
        try bytes.write(to: place)
    }
}

/// As much of Arciva as the app needs, with the rules of `services/uploads.py`.
private final class FakeArciva {
    var states: [String: String] = [:]
    var parts: [String: Data] = [:]
    var stored: [Data] = []
    var announced: [[String: Any]] = []
    var paths: [String] = []
    var questions = 0
    var signedIn = true, breaksAfterPart = false, tooLarge = false, busy = false
    private var number = 0

    var api: ArcivaApi {
        ArcivaApi(origin: "http://pi.local") { [self] request in
            let (status, body) = try answer(request)
            let answer = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
            return (try JSONSerialization.data(withJSONObject: body), answer)
        }
    }

    private func answer(_ request: URLRequest) throws -> (Int, [String: Any]) {
        guard signedIn else { return (401, ["detail": "Not authenticated"]) }
        let path = request.url!.path, id = request.url!.lastPathComponent
        let json = request.httpBody.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
        switch path {
        case "/auth/me":
            return (200, ["id": "7"])
        case "/v1/uploads/check":
            questions += 1
            let sums = json["checksums"] as! [String]
            return (200, ["files": sums.map { ["sha256": $0, "state": states[$0] ?? "new"] }])
        case "/v1/projects/gone/uploads/init":
            return (404, ["detail": "Project not found"])
        case "/v1/uploads/init", "/v1/projects/7/uploads/init":
            paths.append(path)
            if tooLarge { return (413, ["detail": "The file is larger than 1 MB."]) }
            announced.append(json)
            number += 1
            parts["\(number)"] = Data()
            return (201, ["asset_id": "\(number)", "upload_token": "t\(number)"])
        case "/v1/uploads/complete":
            guard let bytes = parts.removeValue(forKey: json["asset_id"] as! String) else { return (400, ["detail": "no upload"]) }
            stored.append(bytes)
            states[sha(bytes)] = "present"
            return (200, ["status": "QUEUED"])
        default:
            guard let part = parts[id], request.value(forHTTPHeaderField: "X-Upload-Token") == "t\(id)" else {
                return (403, ["detail": "invalid upload token"])
            }
            if request.httpMethod == "GET" { return (200, ["received": part.count, "complete": false]) }
            if busy || request.value(forHTTPHeaderField: "Upload-Offset") != "\(part.count)" {
                return (409, ["detail": "The upload goes on in another request."])
            }
            let body = request.httpBody!
            if breaksAfterPart {
                breaksAfterPart = false
                parts[id] = part + body.prefix(body.count / 2)
                throw URLError(.networkConnectionLost)
            }
            parts[id] = part + body
            return (200, ["complete": true])
        }
    }
}

final class BackupTests: XCTestCase {
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    private let arciva = FakeArciva()
    private var log: BackupLog!

    override func setUpWithError() throws { log = try BackupLog(folder: folder, account: "http://pi.local 7") }
    override func tearDown() { try? FileManager.default.removeItem(at: folder) }

    private func bytes(_ size: Int, seed: Int = 1) -> Data { Data((0..<size).map { UInt8($0 * seed % 251) }) }

    private func send(_ files: Photo...) async throws {
        try await Sender(api: arciva.api, log: log, folder: folder.appendingPathComponent("copies")).send(files)
    }

    private func names(_ state: BackupLog.State) -> [String] {
        log.entries.filter { $0.value.state == state }.keys.sorted()
    }

    func testChecksums() {
        XCTAssertEqual(sha(Data()), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
        XCTAssertEqual(sha(Data("abc".utf8)), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        let long = Data(repeating: UInt8(ascii: "a"), count: 1_000)
        XCTAssertEqual(sha(long), "41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3")
    }

    func testSendsWhatIsNewAndOnlyOnce() async throws {
        let photo = Photo("a.jpg", bytes(400_000))
        try await send(photo)
        XCTAssertEqual(arciva.stored, [photo.bytes])
        XCTAssertEqual(photo.copies, 1)
        XCTAssertEqual(arciva.announced[0]["sha256"] as? String, sha(photo.bytes))
        XCTAssertEqual(arciva.announced[0]["size_bytes"] as? Int, 400_000)
        XCTAssertEqual(arciva.announced[0]["folder"] as? String, "iPhone")

        try await send(Photo("copy.jpg", photo.bytes))
        XCTAssertEqual(arciva.stored.count, 1)
        XCTAssertEqual(names(.done), ["a.jpg", "copy.jpg"])
        XCTAssertFalse(FileManager.default.fileExists(atPath: folder.appendingPathComponent("copies").path))
    }

    func testDoesNotSendWhatTheUserDeletedThere() async throws {
        for (index, state) in ["present", "trashed", "deleted"].enumerated() {
            let photo = Photo("\(state).jpg", bytes(1_000, seed: index + 2))
            arciva.states[sha(photo.bytes)] = state
            try await send(photo)
        }
        XCTAssertEqual(names(.done).count, 3)
        XCTAssertTrue(arciva.announced.isEmpty)
    }

    func testGoesOnAfterABreak() async throws {
        let film = Photo("film.mov", bytes(1_000_000))
        arciva.breaksAfterPart = true
        do {
            try await send(film)
            XCTFail("should break")
        } catch { XCTAssertTrue(error is URLError) }
        XCTAssertEqual(names(.open), ["film.mov"])

        // iOS has ended the app in the meantime.
        log = try BackupLog(folder: folder, account: "http://pi.local 7")
        try await send(film)
        XCTAssertEqual(arciva.stored, [film.bytes])
        XCTAssertEqual(arciva.announced.count, 1)
    }

    func testBeginsAgainIfTheServerForgotTheUpload() async throws {
        let photo = Photo("a.jpg", bytes(1_000))
        log.keep(Checksum(sha256: sha(photo.bytes), size: 1_000), of: photo)
        log.keep(OpenUpload(assetId: "99", token: "old"), of: photo)
        try await send(photo)
        XCTAssertEqual(arciva.stored, [photo.bytes])
    }

    func testOneBadFileDoesNotStopTheOthers() async throws {
        try await send(Photo("bad.jpg", Data(), broken: true), Photo("good.jpg", bytes(1_000)))
        XCTAssertEqual(names(.done), ["good.jpg"])
        arciva.tooLarge = true
        try await send(Photo("large.mov", bytes(2_000)))
        XCTAssertEqual(log.entries["large.mov"]?.reason, "The file is larger than 1 MB.")

        try log.forgetFailures()
        XCTAssertEqual(Array(log.entries.keys), ["good.jpg"])
    }

    /// Otherwise the photo would count as sent, and could be deleted from the device.
    func testAPhotoWaitsUntilItsRawFileIsTriedAgain() async throws {
        let main = Photo("1", bytes(1_000)), raw = Photo(BackupLog.rawKey(of: "1"), bytes(2_000), broken: true)
        try await send(raw, main, Photo("2", bytes(3_000)))
        XCTAssertEqual(names(.done), ["1", "2"])
        XCTAssertEqual(names(.failed), [raw.key])

        // The app ends before it has tried anything.
        try log.forgetFailures()
        log = try BackupLog(folder: folder, account: "http://pi.local 7")
        XCTAssertNil(log.entries[raw.key])
        XCTAssertEqual(log.entries["1"]?.state, .open)
        XCTAssertEqual(names(.done), ["2"])

        let stored = arciva.stored.count
        try await send(Photo(raw.key, raw.bytes), main)
        XCTAssertEqual(names(.done), ["1", raw.key, "2"])
        XCTAssertEqual(arciva.stored.count, stored + 1)
        XCTAssertEqual(main.copies, 1, "The main file has not changed.")
    }

    func testABusyServerOrAMissingLoginIsNoFaultOfTheFile() async throws {
        let photo = Photo("a.jpg", bytes(1_000))
        arciva.signedIn = false
        do {
            try await send(photo)
            XCTFail("should wait for the login")
        } catch { XCTAssertEqual((error as? ApiError)?.status, 401) }
        arciva.signedIn = true
        arciva.busy = true
        do {
            try await send(photo)
            XCTFail("should try again later")
        } catch { XCTAssertTrue(error is URLError) }
        XCTAssertTrue(names(.failed).isEmpty)
        arciva.busy = false
        try await send(photo)
        XCTAssertEqual(arciva.stored, [photo.bytes])
    }

    func testStopsWhenItIsCancelled() async throws {
        let photo = Photo("a.jpg", bytes(1_000))
        let run = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            try await send(photo)
        }
        do {
            try await run.value
            XCTFail("should stop")
        } catch { XCTAssertTrue(error is CancellationError) }
        XCTAssertTrue(log.entries.isEmpty)
    }

    func testTheLogSurvivesABrokenLineAndKnowsVersions() async throws {
        let photo = Photo("a.jpg", bytes(1_000))
        try await send(photo)
        let file = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil).first { $0.pathExtension == "jsonl" }!
        let handle = try FileHandle(forWritingTo: file)
        try handle.seekToEnd()
        try handle.write(contentsOf: Data(#"{"file":"b.j"#.utf8))
        try handle.close()

        let again = try BackupLog(folder: folder, account: "http://pi.local 7")
        XCTAssertEqual(again.entries["a.jpg"]?.state, .done)
        XCTAssertNotNil(again.checksum(photo))
        XCTAssertEqual(again.file(ofAsset: "1")?.key, "a.jpg")
        XCTAssertNil(again.file(ofAsset: "2"))
        photo.version = "2"
        XCTAssertNil(again.checksum(photo))
        // Somebody else who logs in on this device.
        XCTAssertTrue(try BackupLog(folder: folder, account: "http://pi.local 8").entries.isEmpty)
    }

    func testOnlyWhatTheServerHasAtThisMomentCanGo() async throws {
        arciva.states = ["a": "present", "raw": "present", "trash": "trashed", "gone": "deleted"]
        let sums = ["a": ["a"], "pair": ["a", "raw"], "half": ["a", "lost"], "trash": ["trash"], "gone": ["gone"], "new": ["new"]]
        let space = SpaceOnPhone<String>(api: arciva.api) { sums[$0] }
        let found = try await space.find(["a", "pair", "half", "trash", "gone", "new", "edited"], limit: 10)
        XCTAssertEqual(found.safe, ["a", "pair"])
        XCTAssertEqual(found.kept, 5)
        XCTAssertFalse(found.more)
    }

    func testFreesSpaceInSteps() async throws {
        let photos = (1...500).map { "p\($0)" }
        for photo in photos { arciva.states[photo] = "present" }
        let space = SpaceOnPhone<String>(api: arciva.api) { [$0] }
        let found = try await space.find(photos, limit: 300)
        XCTAssertEqual(found.safe, Array(photos.prefix(300)))
        XCTAssertTrue(found.more)
        XCTAssertEqual(arciva.questions, 2)
        arciva.signedIn = false
        do {
            _ = try await space.find(photos, limit: 300)
            XCTFail("nothing may go without an answer")
        } catch { XCTAssertTrue(error is ApiError) }
    }

    // MARK: Memory cards

    private func write(_ files: [String: Data], to card: URL) throws {
        for (name, data) in files {
            let place = card.appendingPathComponent(name)
            try FileManager.default.createDirectory(at: place.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: place)
        }
    }

    func testFindsThePhotosOfACard() throws {
        let card = folder.appendingPathComponent("card")
        let names = ["DCIM/100_FUJI/B.RAF", "DCIM/100_FUJI/A.JPG", "clip.MOV", "INDEX.BDM", "a.jpg.xmp", "DCIM/._A.JPG", ".Trash/c.jpg"]
        try write(Dictionary(uniqueKeysWithValues: names.map { ($0, bytes(10)) }).merging(["empty.jpg": Data()]) { $1 }, to: card)
        let files = try MediaFolder(card).files()
        XCTAssertEqual(files.map(\.key), ["DCIM/100_FUJI/A.JPG", "DCIM/100_FUJI/B.RAF", "clip.MOV"])
        XCTAssertEqual(files.map(\.type), ["image/jpeg", "image/x-fuji-raf", "video/quicktime"])
        XCTAssertEqual(MediaKinds.type(of: "IMG_1.CR3"), "image/x-raw")
        XCTAssertThrowsError(try MediaFolder(folder.appendingPathComponent("none")).files())
    }

    func testSendsACardIntoItsProject() async throws {
        let card = folder.appendingPathComponent("card")
        try write(["known.jpg": bytes(1_000), "new.jpg": bytes(2_000)], to: card)
        // The user imports it on purpose, so it is also added if the library has it.
        arciva.states[sha(bytes(1_000))] = "present"
        var finished: [String] = []
        let sender = Sender(api: arciva.api, log: log, folder: folder.appendingPathComponent("copies"), onFinished: { file, reason in
            finished.append(file.name + (reason ?? ""))
        })
        try await sender.send(try MediaFolder(card).files(project: "7"))
        XCTAssertEqual(arciva.paths, Array(repeating: "/v1/projects/7/uploads/init", count: 2))
        XCTAssertEqual(finished, ["known.jpg", "new.jpg"])
        XCTAssertEqual(try MediaFolder(card).files().count, 2, "Nothing on the card may change.")

        try await sender.send(try MediaFolder(card).files(project: "gone"))
        XCTAssertEqual(arciva.paths.last, "/v1/uploads/init")
    }

    func testCopiesACardAndComparesTheCopies() throws {
        let card = folder.appendingPathComponent("card"), here = folder.appendingPathComponent("here")
        try write(["DCIM/a.jpg": bytes(600_000), "b.jpg": bytes(10)], to: card)
        let files = try MediaFolder(card).files()
        for file in files { try MediaFolder(here).keep(file) }
        let copies = try MediaFolder(here).files(project: "7")
        XCTAssertEqual(copies.map(\.key), files.map(\.key))
        XCTAssertEqual(try Data(contentsOf: copies[0].place!), bytes(600_000))
        XCTAssertEqual(copies[0].modified.timeIntervalSince(files[0].modified), 0, accuracy: 1)

        // Half a file of an earlier try, and somebody pulls out the card.
        try bytes(5).write(to: copies[1].place!)
        try MediaFolder(here).keep(files[1])
        XCTAssertEqual(try Data(contentsOf: copies[1].place!), bytes(10))
        try FileManager.default.removeItem(at: card)
        try FileManager.default.removeItem(at: here)
        XCTAssertThrowsError(try MediaFolder(here).keep(files[0])) { XCTAssertTrue($0 is UnreadableFile) }
        XCTAssertTrue(try MediaFolder(here).files().isEmpty)
    }
}
