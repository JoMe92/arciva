# The app without a server: what was looked at

The question: how can the app for phones work with the photos of the phone alone, with no server at all, and take a server later without losing anything?

## Where the app stands

- The interface is the web interface in a WebView. It asks `/v1` and `/auth`, and the app passes these on to the server ([ADR-0012](../../../docs/architecture/adrs/ADR-0012-mobile-app.md)). The first page asks for the address of a server.
- Without a connection, `OfflineServer.kt` answers about 12 kinds of lists and the pictures from what the server said before. It cannot answer anything the server never said.
- Changes wait in the outbox of the interface (`frontend/src/shared/saving/outbox.ts`), in the storage of the WebView. This storage belongs to the address of one server.
- The phone already does the work with pixels itself: the renderer is WebAssembly, an export makes JPEG files with up to 24 megapixels from the file in the gallery (`deviceExport.ts`), and `PhonePictures.kt` serves photos of the gallery in any size.
- So pictures, editing and export exist on the phone. What is missing is the **memory**: which photos and projects there are, and their stars, flags and edits.

## Four ways

| | A. The server on the phone | B. Answers in Kotlin and Swift | C. Shared Rust | **D. A local library in the interface** |
| --- | --- | --- | --- | --- |
| How | The Python server runs inside the app, as in the desktop application | `OfflineServer` learns to answer `/v1` from a database of its own | The logic of the server is written again in Rust, for server and phones | The interface answers its own requests from a store on the phone, below `shared/api/` |
| Written how often | Once | Twice: Android and iPhone, beside the server | Once, but all of it again | Once, for Android, iPhone and tests |
| Everything the server can | Yes, in theory | No, what is written | Later | No, what is written |
| Size and start | Tens of megabytes more, seconds to start on a weak phone | Small | Small | Small |
| Main risk | Many packages of the server have no build for Android | Three implementations drift apart | Years of work | Two implementations drift apart |

**A does not fit.** The server needs PostgreSQL or SQLite drivers, `onnxruntime`, `av`, `cryptography`, the Rust module, a worker and ExifTool, which is Perl. Python runs on Android (Chaquopy 17 supports Python 3.10 to 3.14), but each package with native code needs a wheel for Android. For `pydantic-core`, which FastAPI needs, only wheels of third parties were found, and an older report of a crash. Android also stops processes in the background, and the reference for speed is a Redmi A3. The desktop application can afford a whole server. A phone cannot.

**B doubles the work** for the iPhone, and both would have to follow every change of the API by hand.

**C is the goal that ADR-0012 names** ("rendering and synchronisation will be shared Rust code"), and too large to start with. D does not stand in its way: the part that answers can become Rust later, behind the same interface.

**D is recommended.** All requests of the interface already pass `shared/api/` (22 calls of `fetch` elsewhere have to be moved first). There, a local library can answer instead of a server. It is TypeScript, so it runs on Android, on the iPhone and in the tests of the frontend. The same tests can ask the real server in CI and compare the answers, which keeps both in step.

## Where the data lives

The storage of a WebView is a cache: the system may empty it when space is short, and it belongs to one address. If the address changes because a server is connected, it is gone. This is fine for the outbox of today, and wrong for the only copy of somebody's edits.

So the local library keeps its data in a SQLite file of the app, through a small plugin: rows in, rows out. The interface does the thinking, the app does the keeping. The same file is read by the background run of the backup when a server is connected later.

SQLite as WebAssembly with the private file system of the browser was looked at as well. It needs special headers and a worker, and no source was found that tests it in the WebView of Android. Not used.

## What others do

- **Ente Photos** has a "gallery mode": "Continue without account" on the first page, everything on the device. Signing up later keeps the local data. Naming people and favourites need an account. A mode that shows the photos of the account and the ones not yet backed up together does not exist there.
- **Immich** needs a server. Its app knows photos that are only on the device, beside a connection.
- **Lightroom** on phones edits without the cloud and synchronises when it can. Not checked in detail.

Arciva would do what Ente does at the start, and what Ente lacks afterwards: one timeline of both.

## Not checked

- Whether Android decodes the RAW files of phones (DNG) well enough for a preview. Task 5.2.
- How fast a timeline of 50,000 photos of the gallery is on the Redmi A3. Task 3.1 of `mobile-app` is still open.
- Whether the system backup of Android (up to 25 MB for an app) is enough for the edits of a large gallery. Task 5.9.
- The same for the iPhone.

## Sources

- [Chaquopy](https://github.com/chaquo/chaquopy), and its [packages](https://github.com/chaquo/chaquopy/blob/master/server/pypi/README.md)
- [Mobile wheels of BeeWare](https://beeware.org/mobile-wheels/)
- [Python on Android](https://sources.debian.org/src/python3.14/3.14.3-1/Doc/using/android.rst)
- [SQLite: persistence in WebAssembly](https://sqlite.org/wasm/doc/trunk/persistence.md)
- [SQLite Wasm with the private file system](https://developer.chrome.com/blog/sqlite-wasm-in-the-browser-backed-by-the-origin-private-file-system/)
- [PowerSync: SDK for Capacitor](https://powersync.com/blog/introducing-the-powersync-capacitor-sdk), on native SQLite instead of the storage of the WebView
- [Ente: gallery mode](https://ente.com/help/photos/getting-started/gallery-mode)
- [Immich: mobile app](https://docs.immich.app/features/mobile-app)
