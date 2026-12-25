import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
import XCTest
@testable import ArcivaCore

private let photo = "3f0c8f0e-0000-4000-8000-000000000001"
private let picture = "/v1/assets/\(photo)/thumbs/256?v=abc-1"
private let project = "/v1/projects/\(photo)"

private final class Somebody: Owner {
    var account: String?
    let folder: URL
    init(_ folder: URL) { self.folder = folder }
    func store(_ account: String) -> AnswerStore { AnswerStore(folder.appendingPathComponent(account)) }
}

final class OfflineTests: XCTestCase {
    private let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    private lazy var owner = Somebody(folder)
    private var isThere = true, status = 200, user = "me", text = "first"
    private var asked: [String] = [], changes: [Bool] = []
    private var now = Date(timeIntervalSince1970: 1_000_000)
    private lazy var offline = OfflineServer(
        origin: "http://pi.local", owner: owner, load: { [unowned self] in try answer($0) },
        clock: { [unowned self] in now }, onChange: { [unowned self] in changes.append($0) }
    )

    override func tearDown() { try? FileManager.default.removeItem(at: folder) }

    private func answer(_ request: URLRequest) throws -> (Data, HTTPURLResponse) {
        let path = String(request.url!.absoluteString.dropFirst("http://pi.local".count))
        asked.append(path)
        if !isThere { throw URLError(.cannotConnectToHost) }
        var headers = ["Content-Type": "application/json"], body = #"["\#(text)"]"#
        if path == "/auth/me" { body = #"{"id": "\#(user)"}"# }
        if path.contains("/thumbs/") {
            headers = ["Content-Type": "image/jpeg", "Cache-Control": path.contains("old") ? "no-cache" : "private, immutable"]
            body = text
        }
        return (Data(body.utf8), HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: headers)!)
    }

    @discardableResult
    private func get(_ path: String) async -> String {
        guard let answer = await offline.answer(path) else { return "none" }
        return "\(answer.status) " + String(decoding: answer.content, as: UTF8.self)
    }

    private func check(_ path: String, _ expected: String, line: UInt = #line) async {
        let got = await get(path)
        XCTAssertEqual(got, expected, line: line)
    }

    func testShowsTheLastAnswersWithoutAConnection() async {
        await get("/auth/me")
        await get("\(project)/assets?sort=newest")
        text = "second"
        await check("\(project)/assets?sort=newest", #"200 ["second"]"#)

        isThere = false
        text = "third"
        let kept = await offline.answer("\(project)/assets?sort=newest")
        XCTAssertEqual(kept?.headers["X-Arciva-Kept"], "1000000000")
        XCTAssertEqual(kept?.content, Data(#"["second"]"#.utf8))
        XCTAssertFalse(offline.connected)
        // Another question does not wait for the server again.
        let questions = asked.count
        await check("/auth/me", #"200 {"id": "me"}"#)
        XCTAssertEqual(asked.count, questions)
        let missing = await get("\(project)/assets?sort=name")
        XCTAssertTrue(missing.hasPrefix("503"))

        isThere = true
        now += 11
        await check("\(project)/assets?sort=newest", #"200 ["third"]"#)
        XCTAssertEqual(changes, [false, true])
    }

    func testShowsTheLastAnswerAtOnceIfTheInterfaceAsksForIt() async {
        let list = "/v1/image-hub/assets/compact?mode=all&cursor=100"
        func first(_ path: String) async -> String {
            await String(decoding: offline.answer(path, keptFirst: true)?.content ?? Data(), as: UTF8.self)
        }
        // Nothing is kept yet, so it has to wait.
        var got = await first("/auth/me")
        XCTAssertEqual(got, #"{"id": "me"}"#)
        got = await first(list)
        XCTAssertEqual(got, #"["first"]"#)
        text = "second"
        let questions = asked.count
        got = await first(list)
        XCTAssertEqual(got, #"["first"]"#)
        XCTAssertEqual(asked.count, questions)
        await check(list, #"200 ["second"]"#)

        // Nobody else sees it.
        owner.account = "other"
        text = "third"
        got = await first(list)
        XCTAssertEqual(got, #"["third"]"#)
    }

    func testAsksForAPictureOnlyOnce() async {
        await get("/auth/me")
        await check(picture, "200 first")
        text = "second"
        await check(picture, "200 first")
        XCTAssertEqual(asked.filter { $0 == picture }.count, 1)
        // The address names an older version, so nobody knows how long this is right.
        let old = picture.replacingOccurrences(of: "abc", with: "old")
        await get(old)
        text = "third"
        await check(old, "200 third")
    }

    func testNobodySeesThePhotosOfSomebodyElse() async {
        await get("/auth/me")
        await get("/v1/projects")
        // The login has ended.
        status = 401
        await get("/v1/projects")
        XCTAssertNil(owner.account)
        isThere = false
        for path in ["/v1/projects", "/auth/me"] {
            let got = await get(path)
            XCTAssertTrue(got.hasPrefix("503"), got)
        }

        (isThere, status, user) = (true, 200, "other")
        now += 11
        await get("/auth/me")
        isThere = false
        let other = await get("/v1/projects")
        XCTAssertTrue(other.hasPrefix("503"), other)
        // The first one comes back.
        now += 11
        (isThere, user) = (true, "me")
        await get("/auth/me")
        isThere = false
        await check("/v1/projects", #"200 ["first"]"#)
    }

    func testAProxyWithoutItsServerCountsAsNoConnection() async {
        await get("/auth/me")
        await get("/v1/projects")
        status = 502
        await check("/v1/projects", #"200 ["first"]"#)
        let looks = await get("/v1/looks")
        XCTAssertTrue(looks.hasPrefix("502"))
    }

    func testWhoeverStopsWaitingDoesNotLoseTheConnection() async {
        isThere = false
        let run = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            await get(picture)
        }
        await run.value
        XCTAssertTrue(offline.connected)
    }

    func testBringsKeptListsOfAProjectUpToDate() async throws {
        await get("/auth/me")
        await get("\(project)/assets?sort=newest")
        await get("/v1/projects")
        asked = []
        text = "second"
        try await offline.refresh("\(project)/assets")
        XCTAssertEqual(asked, ["\(project)/assets?sort=newest"])
        isThere = false
        await check("\(project)/assets?sort=newest", #"200 ["second"]"#)
    }

    func testWhatCanBeKept() {
        for path in [
            "/v1/image-hub/changes?since=1", "\(project)/assets/changes", "/v1/export-jobs/\(photo)",
            "/v1/assets/\(photo)/video", "/v1/assets/\(photo)/preview", "/v1/image-hub/originals.zip", "/v1/projects\n",
        ] { XCTAssertNil(OfflineServer.kind(of: path), path) }
        for path in [project, "/v1/image-hub/assets?limit=9&cursor=2", "/v1/assets/\(photo)?project_id=\(photo)"] {
            XCTAssertEqual(OfflineServer.kind(of: path), .list, path)
        }
        XCTAssertEqual(OfflineServer.kind(of: picture), .picture)
    }

    func testMakesPlaceButNotWithProjectsThatAreKept() throws {
        let store = AnswerStore(folder.appendingPathComponent("me"))
        let paths = (1...4).map { "/p/\($0)" }
        for path in paths { try store.keep(.picture, path, type: "image/jpeg", Data(count: 1_000)) }
        try store.setKept("one", [paths[0], "/p/9"])
        XCTAssertEqual(store.keptProjects(), ["one"])
        XCTAssertEqual(store.keptPictures("one").wanted, 2)
        XCTAssertEqual(store.keptPictures("one").here, 1)
        store.trim(to: 2_300)
        XCTAssertTrue(store.has(.picture, paths[0]))
        XCTAssertEqual(paths.filter { store.has(.picture, $0) }.count, 2)
        try store.setKept("one", nil)
        XCTAssertTrue(store.keptProjects().isEmpty)
        store.trim(to: 0)
        XCTAssertTrue(paths.allSatisfy { !store.has(.picture, $0) })
    }
}
