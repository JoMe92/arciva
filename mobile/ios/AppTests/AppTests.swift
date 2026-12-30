import ArcivaCore
import CryptoKit
import Photos
import WebKit
import XCTest
@testable import Arciva

@MainActor
final class AppTests: XCTestCase {
    private var server: FakeServer!
    private var window: UIWindow!
    private var page: PageController!
    private var changes = 0
    private var key: P256.Signing.PrivateKey?

    override func setUp() async throws {
        Server.forget()
        Offline.shared.forgetAll()
        UserDefaults.standard.removeObject(forKey: "app-lock")
        changes = 0
        key = P256.Signing.PrivateKey()
        server = try FakeServer()
        server.answer = { [unowned self] request in
            var answer = FakeServer.Answer()
            // It is asked with a new number each time.
            switch request.path.components(separatedBy: "?nonce=")[0] {
            case "/health":
                answer.body = health(request.path)
            case "/auth/signup" where request.method == "GET":
                answer.body = Data(#"{"open": false, "needs_code": false}"#.utf8)
            case "/v1/login":
                answer.headers["Set-Cookie"] = "session=secret; HttpOnly; SameSite=Lax; Path=/"
            case "/v1/echo":
                let cookie = request.headers["cookie"] ?? "none", origin = request.headers["origin"] ?? "none"
                answer.body = Data("\(cookie)|\(origin)|".utf8) + request.body
            case "/v1/agent":
                answer.body = Data((request.headers["user-agent"] ?? "none").utf8)
            case "/v1/size":
                answer.body = Data("\(request.body.count)".utf8)
            case "/v1/part":
                answer.status = 206
                answer.headers["Content-Range"] = "bytes 2-4/10"
                answer.body = Data((request.headers["range"] ?? "none").utf8)
            default:
                answer.status = request.path == "/auth/me" ? 401 : 404
                answer.body = Data(#"{"detail": "From the server"}"#.utf8)
            }
            return answer
        }
    }

    private func health(_ path: String) -> Data {
        var answer: [String: Any] = ["ok": true]
        let nonce = path.components(separatedBy: "nonce=").last ?? ""
        if let key, let proof = try? key.signature(for: Data("arciva-identity-1\n\(nonce)".utf8)) {
            answer["identity"] = key.publicKey.derRepresentation.base64EncodedString()
            answer["proof"] = proof.derRepresentation.base64EncodedString()
        }
        return (try? JSONSerialization.data(withJSONObject: answer)) ?? Data()
    }

    override func tearDown() async throws {
        page?.webView.stopLoading()
        window?.isHidden = true
        window = nil
        page = nil
        server.stop()
        Server.forget()
    }

    private func open(_ origin: String?) {
        Server.saved = origin
        page = PageController(origin: origin) { [weak self] in self?.changes += 1 }
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first!
        window = UIWindow(windowScene: scene)
        window.rootViewController = page
        window.makeKeyAndVisible()
    }

    /// The result of the body of an asynchronous function in the interface.
    private func run(_ script: String) async throws -> Any? {
        try await page.webView.callAsyncJavaScript(script, contentWorld: .page)
    }

    private func wait(for what: String, _ condition: String, line: UInt = #line) async throws {
        for _ in 0..<240 {
            if try await run("return Boolean(\(condition))") as? Bool == true { return }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        let text = try? await run("return document.documentElement.outerHTML.slice(0, 2000)")
        XCTFail("No \(what). Page: \(text ?? "none")", line: line)
    }

    private func photograph(_ name: String) async throws {
        // Otherwise there may be nothing on it yet.
        _ = try await run("await document.fonts.ready; await new Promise((done) => setTimeout(done, 1000))")
        let picture = try await page.webView.takeSnapshot(configuration: nil)
        XCTAssertGreaterThan(colours(of: picture), 8, "The page is empty.")
        let kept = XCTAttachment(image: picture)
        kept.name = name
        kept.lifetime = .keepAlways
        add(kept)
    }

    private func colours(of picture: UIImage) -> Int {
        let width = 64, height = 64
        var pixels = [UInt32](repeating: 0, count: width * height)
        let context = CGContext(
            data: &pixels, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        )
        context?.draw(picture.cgImage!, in: CGRect(x: 0, y: 0, width: width, height: height))
        return Set(pixels).count
    }

    func testChoosesAServer() async throws {
        open(nil)
        try await wait(for: "form for the address", "document.querySelector('input[name=address]')")
        try await photograph("connect")
        let refused = try await run("""
            return await Capacitor.nativePromise('ArcivaServer', 'connect', {address: 'http://127.0.0.1:1'})
              .then(() => 'ok', (error) => error.message)
            """) as? String
        XCTAssertTrue(refused?.hasPrefix("No server answers") == true, refused ?? "nothing")
        XCTAssertNil(Server.saved)

        // As a user does it.
        _ = try await run("""
            const input = document.querySelector('input[name=address]')
            input.value = '\(server.origin.replacingOccurrences(of: "http://", with: ""))'
            input.form.requestSubmit()
            """)
        for _ in 0..<80 where changes == 0 { try await Task.sleep(nanoseconds: 250_000_000) }
        XCTAssertEqual(changes, 1)
        XCTAssertEqual(Server.saved, server.origin)
    }

    func testInterfaceComesFromTheAppAndDataFromTheServer() async throws {
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[autocomplete=current-password]')")
        XCTAssertTrue(server.requests.contains { $0.method == "GET" && $0.path == "/auth/signup" })
        try await photograph("login")
        let shown = try await run("return document.body.innerText") as? String ?? ""
        XCTAssertTrue(shown.contains(server.origin.replacingOccurrences(of: "http://", with: "")), shown)

        let status = try await run("return (await fetch('/v1/login', {method: 'POST'})).status") as? Int
        XCTAssertEqual(status, 200)
        // The login stays in the app, and the server sees its own address.
        let cookies = try await run("return document.cookie") as? String
        XCTAssertEqual(cookies, "")
        let echo = try await run("return await (await fetch('/v1/echo', {method: 'POST', body: 'hello'})).text()") as? String
        XCTAssertEqual(echo, "session=secret|\(server.origin)|hello")
        let missing = try await run("const r = await fetch('/v1/other'); return r.status + (await r.json()).detail") as? String
        XCTAssertEqual(missing, "404From the server")
        // The server can say in the list of devices that this is the app.
        let agent = try await run("return await (await fetch('/v1/agent')).text()") as? String
        XCTAssertTrue(agent?.hasSuffix("ArcivaApp (iPhone)") == true, agent ?? "none")
        let part = try await run("return await (await fetch('/v1/part', {headers: {Range: 'bytes=2-4'}})).text()") as? String
        XCTAssertEqual(part, "bytes=2-4")
        for request in server.requests where !request.path.hasPrefix("/health?nonce=") {
            XCTAssertTrue(request.path.hasPrefix("/v1/") || request.path.hasPrefix("/auth/"), request.path)
        }
    }

    func testAnotherServerDoesNotGetTheLogin() async throws {
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[type=password]')")
        _ = try await run("await fetch('/v1/login', {method: 'POST'})")

        // Another network, where something else has the same address.
        key = P256.Signing.PrivateKey()
        Server.networkMayHaveChanged()
        let refused = try await run("const r = await fetch('/v1/echo'); return r.status + (await r.json()).detail") as? String
        XCTAssertTrue(refused?.hasPrefix("502Another server") == true, refused ?? "nothing")
        XCTAssertFalse(server.requests.contains { $0.path == "/v1/echo" })
    }

    func testFilesArriveWhole() async throws {
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[type=password]')")
        let size = try await run("""
            const file = new File([new Uint8Array(8 * 1024 * 1024)], 'a.raw')
            return await new Promise((resolve, reject) => {
              const xhr = new XMLHttpRequest()
              xhr.open('PUT', '/v1/size')
              xhr.onload = () => resolve(xhr.responseText)
              xhr.onerror = () => reject(new Error('not sent'))
              xhr.send(file)
            })
            """) as? String
        XCTAssertEqual(size, String(8 * 1024 * 1024))
        // Masks and pictures for the assistant go another way.
        let mask = try await run("""
            const body = new Blob([new Uint8Array(3000)], {type: 'image/png'})
            return await (await fetch('/v1/size', {method: 'POST', body})).text()
            """) as? String
        XCTAssertEqual(mask, "3000")
    }

    /// What the interface needs of WebKit under an address of its own.
    func testWebKitCanDoEverything() async throws {
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[type=password]')")
        let found = try await run("""
            const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
            const worker = new Worker(URL.createObjectURL(new Blob(['postMessage(typeof OffscreenCanvas)'])))
            const canvas = await new Promise((resolve, reject) => {
              worker.onmessage = ({ data }) => resolve(data)
              worker.onerror = () => reject(new Error('no worker'))
            })
            localStorage.setItem('kept', '1')
            const database = await new Promise((resolve) => {
              const open = indexedDB.open('test')
              open.onsuccess = () => resolve('ok')
              open.onerror = () => resolve('none')
            })
            return {
              origin: location.origin,
              hash: typeof crypto.subtle?.digest,
              wasm: String((await WebAssembly.instantiate(wasm)).instance instanceof WebAssembly.Instance),
              canvas, database, kept: localStorage.getItem('kept'),
            }
            """) as? [String: String]
        XCTAssertEqual(found, [
            "origin": "arciva://server", "hash": "function", "wasm": "true", "canvas": "function",
            "database": "ok", "kept": "1",
        ])
    }

    func testASmuggledScriptDoesNotRun() async throws {
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[type=password]')")
        let ran = try await run("""
            const script = document.createElement('script')
            script.textContent = 'window.smuggled = true'
            document.head.append(script)
            return Boolean(window.smuggled)
            """) as? Bool
        XCTAssertEqual(ran, false)
    }

    func testHidesThePageUntilItIsUnlocked() async throws {
        let lock = AppLock.shared
        var questions = 0, isOwner = true
        lock.owner = AppLock.Owner(isKnown: { true }, isHere: { questions += 1; return isOwner })
        var time = ContinuousClock.now
        lock.state = LockState { time }
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[type=password]')")
        let change = { (on: Bool) in
            try await self.run("return (await Capacitor.nativePromise('ArcivaLock', 'change', {enabled: \(on)})).enabled") as? Bool
        }
        let turnedOn = try await change(true)
        XCTAssertEqual(turnedOn, true)
        XCTAssertEqual(questions, 1)
        XCTAssertFalse(lock.isCovered)

        // The overview of open apps shows the cover, but nobody is asked after a short time.
        let scene = window.windowScene!
        lock.leave(scene)
        XCTAssertTrue(lock.isCovered)
        time += .seconds(10)
        lock.comeBack()
        XCTAssertFalse(lock.isCovered)

        isOwner = false
        lock.leave(scene)
        time += .seconds(61)
        lock.comeBack()
        lock.becomeActive()
        for _ in 0..<40 where questions < 2 { try await Task.sleep(nanoseconds: 50_000_000) }
        XCTAssertTrue(lock.isCovered)
        // Somebody else cannot turn it off either.
        let stillOn = try await change(false)
        XCTAssertEqual(stillOn, true)
        XCTAssertTrue(lock.isCovered)
        photographTop(of: scene, "locked")

        isOwner = true
        lock.leave(scene)
        lock.comeBack()
        lock.becomeActive()
        for _ in 0..<40 where lock.isCovered { try await Task.sleep(nanoseconds: 50_000_000) }
        XCTAssertFalse(lock.isCovered)
        let turnedOff = try await change(false)
        XCTAssertEqual(turnedOff, false)
        lock.owner = .ofDevice
        lock.state = LockState()
    }

    /// What lies above the page.
    private func photographTop(of scene: UIWindowScene, _ name: String) {
        let top = scene.windows.max { $0.windowLevel < $1.windowLevel }!
        let picture = UIGraphicsImageRenderer(bounds: top.bounds).image { _ in
            top.drawHierarchy(in: top.bounds, afterScreenUpdates: true)
        }
        let kept = XCTAttachment(image: picture)
        kept.name = name
        kept.lifetime = .keepAlways
        add(kept)
    }

    func testPassesFilesToTheApp() async throws {
        open(server.origin)
        try await wait(for: "login", "document.querySelector('input[type=password]')")
        let answer = try await run("""
            const call = (method, options) => Capacitor.nativePromise('ArcivaFiles', method, options)
            const { id } = await call('create', {name: 'photo.jpg', type: 'image/jpeg'})
            await call('append', {id, data: btoa('hello ')})
            await call('append', {id, data: btoa('world')})
            return await call('append', {id: 'other', data: ''}).then(() => 'ok', (error) => error.message)
            """) as? String
        XCTAssertEqual(answer, "Unknown file")
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("outgoing")
        let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil)?.compactMap { $0 as? URL } ?? []
        let texts = files.filter { $0.lastPathComponent == "photo.jpg" }.compactMap { try? String(contentsOf: $0, encoding: .utf8) }
        XCTAssertTrue(texts.contains("hello world"), "\(files)")
    }

    func testShowsWhatItKnowsWithoutAConnection() async throws {
        let others = server.answer
        let id = "3f0c8f0e-0000-4000-8000-000000000001"
        server.answer = { request in
            var answer = others(request)
            switch request.path {
            case "/auth/me": answer = FakeServer.Answer(body: Data(#"{"id": "7", "email": "test@example.com"}"#.utf8))
            case "/v1/projects": answer = FakeServer.Answer(body: Data("[]".utf8))
            case "/v1/assets/\(id)/thumbs/256?v=1":
                answer = FakeServer.Answer(headers: ["Content-Type": "image/webp", "Cache-Control": "private, immutable"], body: Data("picture".utf8))
            default: break
            }
            return answer
        }
        open(server.origin)
        try await wait(for: "page", "document.querySelector('#root')?.childElementCount")
        let kept = try await run("""
            window.changes = []
            addEventListener('arciva:connection', ({ connected }) => changes.push(connected))
            await fetch('/auth/me')
            await fetch('/v1/projects')
            const pictures = ['/v1/assets/\(id)/thumbs/256?v=1']
            await Capacitor.nativePromise('ArcivaOffline', 'keep', {project: '\(id)', lists: ['/v1/projects'], pictures})
            for (let tries = 0; tries < 40; tries++) {
              const { projects } = await Capacitor.nativePromise('ArcivaOffline', 'status')
              if (!projects[0].running) return projects[0].here
              await new Promise((done) => setTimeout(done, 250))
            }
            """) as? Int
        XCTAssertEqual(kept, 1)

        server.stop()
        let shown = try await run("""
            const text = async (path) => { const answer = await fetch(path, {cache: 'no-store'}); return answer.status + (await answer.text()) }
            return [await text('/v1/projects'), await text('/v1/assets/\(id)/thumbs/256?v=1'), await text('/v1/looks'), String(changes)]
            """) as? [String]
        XCTAssertEqual(shown.map { Array($0.prefix(2)) }, ["200[]", "200picture"])
        XCTAssertTrue(shown?[2].hasPrefix("503") == true, "\(shown ?? [])")
        XCTAssertEqual(shown?.last, "false")

        // Nothing stays after the logout.
        _ = try await run("await Capacitor.nativePromise('ArcivaOffline', 'clear')")
        let status = try await run("return (await fetch('/v1/projects')).status") as? Int
        XCTAssertEqual(status, 503)
    }

    /// A folder of the app takes the place of a card, because nobody can choose one here.
    func testImportsACard() async throws {
        let card = FileManager.default.temporaryDirectory.appendingPathComponent("card")
        try? FileManager.default.removeItem(at: card)
        try FileManager.default.createDirectory(at: card.appendingPathComponent("DCIM"), withIntermediateDirectories: true)
        for name in ["a.jpg", "b.raf"] { try Data(name.utf8).write(to: card.appendingPathComponent("DCIM/\(name)")) }
        let uploads = FakeUploads(), others = server.answer
        server.answer = { uploads.answer(to: $0) ?? others($0) }
        Server.saved = server.origin
        let plugin = CardPlugin(), importer = CardImporter.shared

        for copy in [false, true] {
            var options = try await plugin.describe(card)
            XCTAssertEqual(options["photos"] as? Int, 2)
            options.merge(["account": "7", "copy": copy, "title": "Party", "project": copy ? "9" : "8"]) { $1 }
            _ = try await plugin.call("start", options)
            for _ in 0..<120 where importer.run != nil { try await Task.sleep(nanoseconds: 250_000_000) }
            let status = try await plugin.call("status", [:])
            XCTAssertEqual(status["finished"] as? Bool, true, "\(status)")
            XCTAssertEqual(status["done"] as? Int, 2, "\(status)")
            XCTAssertEqual(status["problem"] as? NSNull, NSNull(), "\(status)")
        }
        XCTAssertEqual(uploads.stored.map { String(decoding: $0, as: UTF8.self) }, ["a.jpg", "b.raf", "a.jpg", "b.raf"])
        XCTAssertEqual(uploads.places, ["/v1/projects/8", "/v1/projects/8", "/v1/projects/9", "/v1/projects/9"])
        // The server has the copies, so they are gone.
        XCTAssertTrue(importer.state.copied.isEmpty)
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        XCTAssertFalse(FileManager.default.fileExists(atPath: documents.appendingPathComponent("Party").path))

        try FileManager.default.removeItem(at: card)
        _ = try await plugin.call("tryAgain", [:])
        for _ in 0..<120 where importer.run != nil { try await Task.sleep(nanoseconds: 250_000_000) }
        XCTAssertEqual(importer.state.problem, "card-gone")
        importer.forgetAll()
    }

    /// The original file of a photo, read without the code of the app.
    private func file(of key: String) async throws -> Data {
        let asset = try XCTUnwrap(PHAsset.fetchAssets(withLocalIdentifiers: [key], options: nil).firstObject)
        let resource = try XCTUnwrap(PHAssetResource.assetResources(for: asset).first { $0.type == .photo })
        return try await withCheckedThrowingContinuation { done in
            var data = Data()
            PHAssetResourceManager.default().requestData(for: resource, options: nil) { data += $0 } completionHandler: { error in
                if let error { done.resume(throwing: error) } else { done.resume(returning: data) }
            }
        }
    }

    /// Adds a picture to the library of the simulator, sends all of it, and looks what arrived.
    func testBacksUpThePhotos() async throws {
        // Otherwise iOS asks, and nobody answers.
        let permission = PHPhotoLibrary.authorizationStatus(for: .readWrite)
        guard permission == .authorized else {
            return XCTFail("The app may not use the photos (\(permission.rawValue)), see ios.yml.")
        }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let picture = UIGraphicsImageRenderer(size: CGSize(width: 300, height: 200), format: format).image { context in
            UIColor.orange.setFill()
            context.fill(CGRect(x: 0, y: 0, width: 300, height: 200))
        }.jpegData(compressionQuality: 0.9)!
        var id: String?
        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: .photo, data: picture, options: nil)
            id = request.placeholderForCreatedAsset?.localIdentifier
        }
        let key = try XCTUnwrap(id)

        let uploads = FakeUploads()
        let others = server.answer
        server.answer = { uploads.answer(to: $0) ?? others($0) }
        open(server.origin)
        try await wait(for: "page", "document.querySelector('#root')?.childElementCount")
        // The page knows a photo of the phone before the server has it.
        let shown = try await run("""
            const answer = await fetch('/_phone/\(key)?size=128')
            const picture = await createImageBitmap(await answer.blob())
            return answer.headers.get('content-type') + ' ' + Math.max(picture.width, picture.height)
            """) as? String
        XCTAssertEqual(shown?.hasPrefix("image/jpeg "), true, shown ?? "nothing")

        let call = "Capacitor.nativePromise"
        let account = try await run("return (await \(call)('ArcivaBackup', 'change', {enabled: true})).enabled") as? Bool
        XCTAssertEqual(account, true)
        let waiting = try await run("""
            const { account, photos } = await \(call)('ArcivaPhone', 'photos')
            return account + ' ' + photos.some((photo) => photo.id === '\(key)')
            """) as? String
        XCTAssertTrue(waiting?.hasPrefix("7 ") == true, waiting ?? "nothing")
        for _ in 0..<240 where Backup.shared.isRunning { try await Task.sleep(nanoseconds: 250_000_000) }

        let status = try await run("return await \(call)('ArcivaBackup', 'status')") as? [String: Any]
        XCTAssertEqual(status?["problem"] as? NSNull, NSNull(), "\(status ?? [:])")
        XCTAssertEqual(status?["done"] as? Int, status?["photos"] as? Int, "\(status ?? [:])")
        XCTAssertEqual((status?["failed"] as? [Any])?.count, 0, "\(status ?? [:])")
        // iOS may write something into a new picture. What counts is the file in its library.
        let kept = try await file(of: key)
        let sent = "\(uploads.names) with \(uploads.stored.map(\.count)) bytes, not \(kept.count) (\(picture.count) before)"
        XCTAssertTrue(uploads.stored.contains(kept), "The picture must arrive as it is: \(sent)")
        XCTAssertTrue(uploads.names.allSatisfy { $0.contains(".") }, "\(uploads.names)")

        let left = try await run("return (await \(call)('ArcivaPhone', 'photos')).photos.length") as? Int
        XCTAssertEqual(left, 0)
        let space = try await run("const { photos, bytes } = await \(call)('ArcivaPhone', 'backedUp', {days: 0}); return photos && bytes") as? Int
        XCTAssertGreaterThanOrEqual(space ?? 0, kept.count)

        // Without a connection, an export uses the file that became this photo of the server.
        let number = try XCTUnwrap(uploads.stored.firstIndex(of: kept)) + 1
        let original = try await run("""
            const answers = await Promise.all(['\(number)', '\(number)?pixels=15000', '9999'].map((id) => fetch('/_phone/original/' + id)))
            const pictures = await Promise.all(answers.slice(0, 2).map(async (answer) => createImageBitmap(await answer.blob())))
            return [...pictures.map(({ width, height }) => width + 'x' + height), String(answers[2].status)]
            """) as? [String]
        XCTAssertEqual(original, ["300x200", "150x100", "404"])

        // Another run has nothing to send.
        let before = uploads.stored.count
        Backup.shared.start(anew: true)
        for _ in 0..<240 where Backup.shared.isRunning { try await Task.sleep(nanoseconds: 250_000_000) }
        XCTAssertEqual(uploads.stored.count, before)
    }
}

/// The uploads of Arciva, as far as the backup needs them.
private final class FakeUploads {
    private var parts: [String: Data] = [:]
    private(set) var stored: [Data] = []
    private(set) var names: [String] = []
    /// Of the library or of a project.
    private(set) var places: [String] = []

    func answer(to request: FakeServer.Request) -> FakeServer.Answer? {
        let json = (try? JSONSerialization.jsonObject(with: request.body)) as? [String: Any] ?? [:]
        switch (request.method, request.path) {
        case ("GET", "/auth/me"):
            return body(["id": "7", "email": "test@example.com"])
        case ("POST", "/v1/uploads/check"):
            let sums = json["checksums"] as? [String] ?? []
            return body(["files": sums.map { ["sha256": $0, "state": "new"] }])
        case ("POST", "/v1/projects"):
            return body(["id": json["id"] ?? ""])
        case ("POST", _) where request.path.hasSuffix("/uploads/init"):
            places.append(String(request.path.dropLast("/uploads/init".count)))
            names.append(json["filename"] as? String ?? "")
            let id = String(names.count)
            parts[id] = Data()
            return body(["asset_id": id, "upload_token": "t"])
        case ("POST", "/v1/uploads/complete"):
            stored.append(parts.removeValue(forKey: json["asset_id"] as? String ?? "") ?? Data())
            return body(["status": "QUEUED"])
        case ("PUT", _) where request.path.hasPrefix("/v1/uploads/"):
            parts[String(request.path.dropFirst("/v1/uploads/".count)), default: Data()] += request.body
            return body(["complete": true])
        default:
            return nil
        }
    }

    private func body(_ json: [String: Any]) -> FakeServer.Answer {
        FakeServer.Answer(body: (try? JSONSerialization.data(withJSONObject: json)) ?? Data())
    }
}
