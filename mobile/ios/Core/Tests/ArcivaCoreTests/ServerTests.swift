import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import ArcivaCore

final class ServerTests: XCTestCase {
    func testAddresses() {
        XCTAssertEqual(ServerAddress.candidates(" Photos.Example.com "), ["https://photos.example.com"])
        XCTAssertEqual(ServerAddress.candidates("raspberrypi:8000"), ["https://raspberrypi:8000", "http://raspberrypi:8000"])
        XCTAssertEqual(ServerAddress.candidates("192.168.1.5"), ["https://192.168.1.5", "http://192.168.1.5"])
        XCTAssertEqual(ServerAddress.candidates("http://photos.example.com:80/library"), ["http://photos.example.com"])
        for wrong in ["", "ftp://x", "https://", "me@photos.example.com", "a b"] {
            XCTAssertEqual(ServerAddress.candidates(wrong), [], wrong)
        }
    }

    func testOnlyTheHomeNetworkMayGoWithoutHttps() {
        for name in ["pi", "pi.local", "nas.fritz.box", "10.0.0.1", "172.16.0.1", "100.100.1.1", "127.0.0.1", "::1", "[fd00::1]"] {
            XCTAssertTrue(ServerAddress.isLocal(name), name)
        }
        for name in ["example.com", "172.32.0.1", "100.128.0.1", "8.8.8.8", "2001:db8::1", "10.0.0.1.example.com"] {
            XCTAssertFalse(ServerAddress.isLocal(name), name)
        }
    }

    private func finder(_ answers: [String: (Int, [String: String], String)]) -> ServerFinder {
        ServerFinder(ServerQuestion(load: { request in
            XCTAssertEqual(request.value(forHTTPHeaderField: "Sec-Arciva-Client"), "ios")
            // The number is another one each time.
            let place = request.url!.absoluteString.components(separatedBy: "?nonce=")[0]
            guard let (status, headers, text) = answers[place] else {
                throw URLError(.cannotConnectToHost)
            }
            let answer = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: headers)!
            return (Data(text.utf8), answer)
        }, isProof: { identity, _, proof in identity == proof }))
    }

    private func problem(_ input: String, _ answers: [String: (Int, [String: String], String)]) async -> ServerFinder.Problem? {
        do {
            _ = try await finder(answers).find(input)
            return nil
        } catch {
            return error as? ServerFinder.Problem
        }
    }

    func testFindsAServer() async throws {
        let ok = (200, [String: String](), "{\"ok\": true}")
        let plain = try await finder(["http://pi/health": ok]).find("pi")
        XCTAssertEqual(plain, .init(origin: "http://pi", identity: nil))
        let moved = try await finder([
            "http://pi/health": (301, ["Location": "https://photos.example.com/health"], ""),
            "https://photos.example.com/health": ok,
        ]).find("http://pi")
        XCTAssertEqual(moved, .init(origin: "https://photos.example.com", identity: nil))
        let known = try await finder(["http://pi/health": (200, [:], #"{"ok": true, "identity": "key", "proof": "key"}"#)]).find("pi")
        XCTAssertEqual(known.identity, "key")
    }

    func testSaysWhatIsWrong() async {
        let none = await problem("pi", [:])
        XCTAssertEqual(none, .noAnswer)
        let other = await problem("pi", ["http://pi/health": (200, [:], "<html>")])
        XCTAssertEqual(other, .notArciva)
        // It has only copied the key of somebody else.
        let copied = await problem("pi", ["http://pi/health": (200, [:], #"{"ok": true, "identity": "key", "proof": "x"}"#)])
        XCTAssertEqual(copied, .notArciva)
        // A login must not leave HTTPS because of a redirect.
        let unsafe = await problem("https://a.example.com", [
            "https://a.example.com/health": (302, ["Location": "http://a.example.com/health"], ""),
            "http://a.example.com/health": (200, [:], "{\"ok\": true}"),
        ])
        XCTAssertEqual(unsafe, .notArciva)
        let circle = await problem("https://a.example.com", [
            "https://a.example.com/health": (302, ["Location": "https://b.example.com/"], ""),
            "https://b.example.com/health": (302, ["Location": "https://a.example.com/"], ""),
        ])
        XCTAssertEqual(circle, .notArciva)
    }
}

final class ServerCheckTests: XCTestCase {
    private var key: String? = "one"
    private var questions = 0
    private var now = Date(timeIntervalSince1970: 0)
    private var learned: [String] = []

    private func check(_ origin: String = "http://pi", _ identity: String? = nil) -> ServerCheck {
        ServerCheck(origin: origin, identity: identity, question: ServerQuestion(load: { [unowned self] request in
            questions += 1
            try await Task.sleep(nanoseconds: 20_000_000)
            var answer: [String: Any] = ["ok": true]
            if let key { answer.merge(["identity": key, "proof": key + request.url!.query!]) { $1 } }
            let head = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (try JSONSerialization.data(withJSONObject: answer), head)
        }, isProof: { $2 == $0 + "nonce=" + $1 }), clock: { [unowned self] in now }, onIdentity: { [unowned self] in learned.append($0) })
    }

    private func isOther(_ check: ServerCheck) async -> Bool {
        do {
            try await check.check()
            return false
        } catch { return error as? ServerQuestion.Problem == .otherServer }
    }

    func testAsksOnceForManyRequestsAndAgainInAnotherNetwork() async throws {
        let check = check()
        async let first: Void = check.check()
        async let second: Void = check.check()
        _ = try await (first, second)
        XCTAssertEqual(questions, 1)
        XCTAssertEqual(learned, ["one"])
        now += 9 * 60
        try await check.check()
        XCTAssertEqual(questions, 1)
        now += 60
        try await check.check()
        XCTAssertEqual(questions, 2)

        key = "two"
        check.forget()
        let other = await isOther(check)
        XCTAssertTrue(other)
        XCTAssertFalse(check.isTrusted)
        // No key at all does not help either.
        key = nil
        let without = await isOther(check)
        XCTAssertTrue(without)
        key = "one"
        try await check.check()
        XCTAssertEqual(learned, ["one"])
    }

    func testAnOlderServerGetsItsKeyLater() async throws {
        key = nil
        let check = check()
        try await check.check()
        XCTAssertTrue(learned.isEmpty)
        key = "one"
        check.forget()
        try await check.check()
        XCTAssertEqual(learned, ["one"])
    }

    func testCertificatesAreEnough() async throws {
        try await check("https://photos.example.com").check()
        XCTAssertEqual(questions, 0)
    }

    #if canImport(CryptoKit)
    func testKnowsTheSignatureOfTheServer() {
        // Made by `services/identity.py`.
        let identity = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYRDF9xctk3nVFBn7FUxZVRm/PDL17wTPysxqIIbUYomxw8fk4gzIVPUy77+Wq7HJrKBsi+/Qr9BK82XfIgljJw=="
        let proof = "MEUCIQDev9SnHkd2DeC1WPHPTQwiT78KSu7sAB2QVyJXI2RrsAIgfiwk0TfHYK2F+6Z/qYyzMwr/6l57d9i6Fj9nlGCQvxE="
        XCTAssertTrue(ServerIdentity.isProof(identity, "abcdefghijklmnopqrstuv", proof))
        XCTAssertFalse(ServerIdentity.isProof(identity, "abcdefghijklmnopqrstuw", proof))
        XCTAssertFalse(ServerIdentity.isProof("x", "abcdefghijklmnopqrstuv", proof))
    }
    #endif
}

final class PageRequestTests: XCTestCase {
    private func kind(_ url: String) -> PageRequest { PageRequest(URL(string: url)!) }

    func testWhereAnswersComeFrom() {
        XCTAssertEqual(kind("arciva://server/"), .file("index.html"))
        XCTAssertEqual(kind("arciva://server/library?x=1"), .file("index.html"))
        XCTAssertEqual(kind("arciva://server/assets/index-1.js"), .file("assets/index-1.js"))
        XCTAssertEqual(kind("arciva://server/assets/../../secret.txt"), .unknown)
        XCTAssertEqual(kind("arciva://server/assets/%2e%2e/secret.txt"), .unknown)
        XCTAssertEqual(kind("arciva://server/v1/hub?q=a%20b%2Fc"), .server("/v1/hub?q=a%20b%2Fc"))
        XCTAssertEqual(kind("arciva://server/auth/me"), .server("/auth/me"))
        XCTAssertEqual(kind("arciva://server/health"), .server("/health"))
        XCTAssertEqual(kind("arciva://server/_phone/AB-1/L0/001?size=512"), .phone("AB-1/L0/001", size: 512))
        XCTAssertEqual(kind("arciva://server/_phone/AB-1/L0/001"), .phone("AB-1/L0/001", size: 2048))
        XCTAssertEqual(kind("arciva://server/_phone/original/ab-1?pixels=9000"), .original(asset: "ab-1", pixels: 9_000))
        XCTAssertEqual(kind("arciva://server/_phone/original/ab-1"), .original(asset: "ab-1", pixels: 24_000_000))
        XCTAssertEqual(kind("arciva://server/_phone/../secret"), .unknown)
        XCTAssertEqual(kind("https://example.com/v1/x"), .unknown)
    }

    func testAsksTheServerAsABrowser() throws {
        var request = URLRequest(url: URL(string: "arciva://server/v1/projects?a=1")!)
        request.httpMethod = "POST"
        request.httpBody = Data("{}".utf8)
        request.setValue("arciva://server", forHTTPHeaderField: "Origin")
        request.setValue("arciva://server/library", forHTTPHeaderField: "Referer")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let sent = try XCTUnwrap(PageRequest.forServer(request, origin: "https://photos.example.com"))
        XCTAssertEqual(sent.url?.absoluteString, "https://photos.example.com/v1/projects?a=1")
        XCTAssertEqual(sent.httpMethod, "POST")
        XCTAssertEqual(sent.httpBody, Data("{}".utf8))
        XCTAssertEqual(sent.value(forHTTPHeaderField: "Origin"), "https://photos.example.com")
        XCTAssertNil(sent.value(forHTTPHeaderField: "Referer"))
        XCTAssertEqual(sent.value(forHTTPHeaderField: "Sec-Arciva-Client"), "ios")
        XCTAssertEqual(sent.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertNil(PageRequest.forServer(URLRequest(url: URL(string: "arciva://server/library")!), origin: "https://x"))
    }

    func testKeepsTheLoginInTheApp() {
        let answer = HTTPURLResponse(
            url: URL(string: "https://x/v1")!, statusCode: 200, httpVersion: nil,
            headerFields: ["Set-Cookie": "session=1", "Content-Encoding": "gzip", "Content-Length": "9", "ETag": "a"]
        )!
        XCTAssertEqual(PageRequest.headers(of: answer), ["etag": "a"])
    }

    func testNamesOfFiles() {
        XCTAssertEqual(FileNames.safe("../a/b:c?.jpg"), "bc.jpg")
        XCTAssertEqual(FileNames.safe("..."), "file")
        XCTAssertEqual(FileNames.safe("Übung 1.jpg"), "Übung 1.jpg")
    }
}
