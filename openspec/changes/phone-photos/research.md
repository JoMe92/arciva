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

**D is recommended.** Everything the interface asks in JSON ends in one function below `shared/api/` (7 calls of `fetch` elsewhere have to be moved first). There, a local library can answer instead of a server. Pictures do not pass it: they are addresses that the app answers itself. It is TypeScript, so it runs on Android, on the iPhone and in the tests of the frontend. The same tests can ask the real server in CI and compare the answers, which keeps both in step.

## Where the data lives

The storage of a WebView belongs to one address. If the address changes because a server is connected, it is gone. The system may also empty it when space is short, but this is not confirmed (see [section 10](#10-storage-of-a-webview-on-android)). This is fine for the outbox of today, and wrong for the only copy of somebody's edits.

So the local library keeps its data in a SQLite file of the app, through a small plugin: rows in, rows out. The interface does the thinking, the app does the keeping. The background run of the backup sends files only. Changes are sent by the interface while the app is open, so their protocol exists once.

SQLite as WebAssembly with the private file system of the browser was looked at as well. It needs special headers and a worker, and no source was found that tests it in the WebView of Android. Not used.

## What others do

- **Ente Photos** has a "gallery mode": "Continue without account" on the first page, everything on the device. Signing up later keeps the local data. Naming people and favourites need an account. A mode that shows the photos of the account and the ones not yet backed up together does not exist there.
- **Immich** needs a server. Its app knows photos that are only on the device, beside a connection.
- **Lightroom** on phones edits without the cloud and synchronises when it can. Not checked in detail.

Arciva would do what Ente does at the start, and what Ente lacks afterwards: one timeline of both.

## Facts of Android

Everything below comes from the pages linked in each section, read on 2026-12-26. Nothing was tested on a device. Items marked "not confirmed" or "inference" have no primary source behind them.

### 1. WorkManager and metered networks, Data Saver

- **Unmetered constraint:** one work request can require it with `Constraints.Builder().setRequiredNetworkType(NetworkType.UNMETERED)`. The values are `NOT_REQUIRED`, `CONNECTED`, `UNMETERED`, `NOT_ROAMING`, `METERED` and `TEMPORARILY_UNMETERED`, and a request carries one of them. Holds for all WorkManager versions (1.0.0+), so minSdk 26 is fine. https://developer.android.com/reference/androidx/work/NetworkType
- **Network becomes metered while running:** the constraint is no longer met and WorkManager stops the worker. It calls `ListenableWorker.onStopped()`, `isStopped` becomes true, and the result the worker returns is ignored. https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/manage-work#stop-worker
- **Reason for the stop:** `WorkInfo.getStopReason()` returns `STOP_REASON_CONSTRAINT_CONNECTIVITY` (7). It needs WorkManager 2.9.0+ and Android 12 (API 31)+; below that the reason is not available. https://developer.android.com/reference/androidx/work/WorkInfo
- **`TEMPORARILY_UNMETERED` is different:** the docs say the capability can be removed at any time and the worker itself must stop transfers that should not run on a metered network.
- **Detecting "metered":** `ConnectivityManager.isActiveNetworkMetered()` is the documented check. The finer per-network check (`NetworkCapabilities.NET_CAPABILITY_NOT_METERED` through a `NetworkCallback`) is from my knowledge; I did not fetch that reference page.
- **Data Saver (Android 7.0, API 24+):** `ConnectivityManager.getRestrictBackgroundStatus()` returns one of three values:
  - `RESTRICT_BACKGROUND_STATUS_DISABLED`: Data Saver is off.
  - `RESTRICT_BACKGROUND_STATUS_ENABLED`: background data on metered networks is blocked for this app.
  - `RESTRICT_BACKGROUND_STATUS_WHITELISTED`: Data Saver is on, but the user exempted the app.
- **Changes to Data Saver:** the broadcast `ACTION_RESTRICT_BACKGROUND_CHANGED` reaches only receivers registered at runtime, not manifest receivers. The settings screen for an exemption opens with `Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS`. https://developer.android.com/develop/connectivity/network-ops/data-saver
- **Caveat:** "metered" is not the same as "mobile". The Data Saver page shows that a Wi-Fi network can be set as metered.

### 2. Foreground services of type dataSync and long uploads

- **Limit:** for apps that target Android 15 (API 35)+, `dataSync` services may run a total of 6 hours in a 24-hour period, shared by all `dataSync` services of the app. `mediaProcessing` has its own 6 hours. https://developer.android.com/develop/background-work/services/fgs/timeout
- **Reset:** the limit applies while the app is in the background. When the user brings the app to the foreground, the timer resets and 6 hours are available again.
- **At the limit:** the system calls `Service.onTimeout(int, int)` and the service is no longer a foreground service. It has "a few seconds" to call `stopSelf()`; otherwise the app fails with `RemoteServiceException` ("did not stop within its timeout").
- **Starting again after the limit:** a new `dataSync` service throws `ForegroundServiceStartNotAllowedException` ("Time limit already exhausted for foreground service type dataSync").
- **Testing:** `adb shell am compat enable FGS_INTRODUCE_TIME_LIMITS <package>`, and `adb shell device_config put activity_manager data_sync_fgs_timeout_duration <ms>` shortens the limit.
- **What Google recommends:**
  - Transfers the user starts and wants to watch: a user-initiated data transfer (UIDT) job, Android 14 (API 34)+.
  - Automatic, interruptible work: WorkManager, for tasks under 10 minutes that can be stopped and retried.
  - Foreground services: only for short, critical tasks or when WorkManager is not an option; `dataSync` is not in the table of recommended types. https://developer.android.com/develop/background-work/background-tasks/data-transfer-options
- **UIDT jobs in detail:**
  - Use `JobInfo.Builder.setUserInitiated(true)` with the permission `RUN_USER_INITIATED_JOBS`, a required network and a notification set with `JobService.setNotification()`.
  - They can only be scheduled while the app is visible (or may start activities from the background); otherwise `RESULT_FAILURE`. The reference says they must not be used for automatic features.
  - They are exempt from job quotas and App Standby Buckets, and no fixed time limit is documented.
  - The system still stops them when a constraint fails, on thermal pressure, on low memory, or when the job "has run for longer than necessary". It then calls `onStopJob()` and retries later.
  - If the user presses Stop in the Task Manager, the process is killed, `onStopJob()` is not called and the app cannot reschedule the job.
  - There is no Jetpack wrapper; below Android 14 the fallback is a WorkManager foreground worker. https://developer.android.com/develop/background-work/background-tasks/uidt
- **WorkManager long-running workers:** `setForeground()` runs a foreground service, so the same 6-hour limit applies (`STOP_REASON_FOREGROUND_SERVICE_TIMEOUT`). From Android 16 these workers can also use up the app's job quota. https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/long-running
- **Meaning for a first backup of 50 GB (my calculation, not from the docs):**

  | Upstream speed | Per 6-hour window | Time for 50 GB |
  | --- | --- | --- |
  | about 18.5 Mbit/s | 50 GB | one window |
  | 10 Mbit/s | about 27 GB | 2 days |
  | 5 Mbit/s | about 13.5 GB | about 4 days |

- **Plan consequence:** the upload must be resumable per file or chunk. The first backup fits a UIDT job, because the user starts it and sees a progress notification. Automatic daily backup of new photos fits WorkManager with small units of work.

### 3. Deleting photos the app does not own

- **APIs:** `MediaStore.createDeleteRequest(resolver, uris)` and `createTrashRequest(resolver, uris, value)` exist from Android 11 (API 30). They return a `PendingIntent` to launch with `startIntentSenderForResult`; `RESULT_OK` means the user agreed and the operation has already finished. https://developer.android.com/reference/android/provider/MediaStore
- **One dialog for many files:** yes. Both take a collection of URIs and show one system prompt for the whole group. https://developer.android.com/training/data-storage/shared/media#manage-groups-files
- **Upper bound:** apps that target Android 16 (API 36) may send at most 2000 URIs per request; more throws `IllegalArgumentException`. For lower targets no limit is documented.
- **Trash:** sets `IS_TRASHED`. Trashed items are deleted when `DATE_EXPIRES` passes, "typically 30 days". https://developer.android.com/reference/android/provider/MediaStore.MediaColumns#DATE_EXPIRES
- **No dialog at all:** from Android 12 (API 31) the special access `MANAGE_MEDIA` lets these requests run without a prompt. The user grants it in settings through `Settings.ACTION_REQUEST_MANAGE_MEDIA`; check with `MediaStore.canManageMedia()`. I did not check whether Google Play restricts this permission.
- **Android 10 (API 29):** no batch API. `ContentResolver.delete()` throws `RecoverableSecurityException` and the user must confirm each file.
- **Android 8 and 9 (API 26–28):** scoped storage does not apply; deleting needs `WRITE_EXTERNAL_STORAGE`.

### 4. MediaStore identity

- **`_ID`:** the reference only says "The unique ID for a row". No page I read guarantees that it survives anything, so each of the four cases below is unconfirmed by primary documentation.
  - **Move to another folder:** Stack Overflow answers say the ID changes when a file is moved outside MediaStore, because the row is deleted and a new one inserted. A move through `ContentResolver.update()` of `RELATIVE_PATH` is documented as moving the file; I infer the row and ID stay.
  - **Edit by another app:** not confirmed. Inference: overwriting in place keeps the row, while an editor that saves a copy creates a new ID.
  - **Reinstall of the app:** the rows belong to the system provider, so I infer the IDs do not change. What is documented is that ownership is lost: after a reinstall the app needs the read permission even for files it created. https://developer.android.com/training/data-storage/shared/media#app-attribution
  - **Restore to a new phone:** not confirmed. Inference: the files are scanned anew, so IDs and `DATE_ADDED` are new.
- **Database rebuild:** `MediaStore.getVersion()` changes "whenever the media store changes substantially". The docs then tell you to assume generation numbers were reset and to do a full sync. AOSP has flags for "stable URIs" and commits about backup of row IDs, but I found no documentation of what they guarantee.
- **Other columns:**

  | Column | API | What the reference says |
  | --- | --- | --- |
  | `DATE_ADDED` | 1 | Seconds; "time the media item was first added" |
  | `DATE_MODIFIED` | 1 | `File.lastModified()`; can change through `setLastModified` or a wrong clock |
  | `GENERATION_ADDED`, `GENERATION_MODIFIED` | 30 | Monotonic counters; more robust than the dates; reset when `getVersion()` changes |
  | `DOCUMENT_ID`, `INSTANCE_ID`, `ORIGINAL_DOCUMENT_ID` | 29 | Read from XMP; `null` without XMP |
  | `OWNER_PACKAGE_NAME` | 29 | May be `NULL`; from Android 14 limited by package visibility |
  | `DATE_TAKEN` | 29 | Milliseconds, from EXIF |

  https://developer.android.com/reference/android/provider/MediaStore.MediaColumns
- **Plan consequence:** treat `_ID` as a local handle that can be invalidated. Identify a file by a content hash, with `SIZE` plus `DATE_MODIFIED` as a cheap pre-check, and use `GENERATION_MODIFIED` and `getVersion()` to find changes (Android 11+; on Android 8–10 only the dates exist). The hash recommendation is mine, not Google's.

### 5. Decoding DNG and other RAW files; HEIC and AVIF in the WebView

- **DNG in the platform decoder:** Skia's `SkRawCodec` sits behind `BitmapFactory` and `ImageDecoder`. The NDK guide lists "Digital negatives (via the DNG SDK)" among supported formats. https://developer.android.com/ndk/guides/image-decoder
- **From which version:** not confirmed. The Skia change that added RAW decoding is from January 2016, which fits Android 7.0 (API 24), but no official page states it. The supported-formats table does not list DNG at all. https://developer.android.com/media/platform/supported-formats
- **Embedded preview:** `SkRawCodec::MakeFromStream` first asks the piex library for a preview. If the file has a JPEG preview, the decoder returns that JPEG; only otherwise does it render the sensor data with the DNG SDK. The bitmap can therefore be the embedded preview at preview resolution, with no option to choose. This is read from the source by a summarising tool, not from documentation. https://skia.googlesource.com/skia/+/HEAD/src/codec/SkRawCodec.cpp
- **Explicit thumbnail:** AndroidX `ExifInterface` reads "JPEG, PNG, WebP, HEIC (on API 28+), DNG, CR2, NEF, NRW, ARW, RW2, ORF, PEF, SRW, RAF, AVIF (on API 31+)" and offers `hasThumbnail()`, `getThumbnail()` and `getThumbnailRange()`. https://developer.android.com/reference/androidx/exifinterface/media/ExifInterface
- **HEIF/HEIC natively:** decoding from Android 9, "device optional"; check `ImageDecoder.isMimeTypeSupported("image/heif")`. `ImageDecoder` itself is API 28+.
- **AVIF natively:** 8-bit decoding from Android 12.
- **HEIC in the WebView:** caniuse lists Chrome as not supporting HEIC. I found no WebView-specific primary source, but the WebView is Chromium. Plan to convert HEIC to JPEG or WebP natively or on the server. https://caniuse.com/heif
- **AVIF in the WebView:** the Chrome 89 beta post (January 2021) says AVIF decoding now works "on Android and WebView"; desktop had it from Chrome 85. Other data sets give different Android versions, so 89 is the best-supported figure, not a certain one. The WebView updates independently of the OS, so check the WebView version, not the Android version. https://blog.chromium.org/2021/01/
- **`createImageBitmap`:** I found no separate statement; it uses the same image decoders as `img`.

### 6. Android Auto Backup

- **Limit:** 25 MB per app and user. Above it the system calls `onQuotaExceeded()` and backs up nothing until the data is smaller again. https://developer.android.com/identity/data/autobackup
- **Included by default:**
  - shared preferences,
  - `getFilesDir()` and `getDir()`,
  - `getDatabasePath()`, so a SQLite file in `databases/` is included,
  - `getExternalFilesDir()`.
- **Always excluded:** `getCacheDir()`, `getCodeCacheDir()` and `getNoBackupFilesDir()`.
- **How often:** when backup is enabled, at least 24 hours have passed, the device is idle and on Wi-Fi (unless the user allowed mobile data). "In practice … roughly every night", only if data changed, and only the newest backup is kept.
- **Google storage:** "The saved data does not count toward the user's personal Google Drive quota", and there is no charge.
- **Versions:** apps that target and run on Android 6.0+. End-to-end encrypted on Android 9+ with a screen lock.
- **Rules:** `android:fullBackupContent` for Android 11 and lower, `android:dataExtractionRules` for Android 12+, with separate rules for cloud backup and device-to-device transfer.
- **Restore:** happens at install, before the first launch.
- **Plan consequence:** a database with a row per photo can pass 25 MB for a large library, and then nothing is backed up. Either exclude it and rebuild from the server, or keep a small separate file for what must survive.
- **WebView data:** inference only. The WebView directory is created through `getDir`, so it would be included by default; I did not confirm this.

### 7. Google Play policy and F-Droid

- **Photo and video permissions:** apps that target Android 13+ may request `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` only if system pickers are not sufficient for core functionality. Permitted are apps "whose core functionality revolves around broad access to Photos and Videos". The example given is apps "managing and maintaining all of users' photos/videos", called gallery apps. https://support.google.com/googleplay/android-developer/answer/14115180
- **Backup apps:** not named on the pages I read. A gallery with backup fits the wording "managing and maintaining all of users' photos/videos", but approval is Google's decision in the review.
- **What to declare:** a declaration in Play Console that explains why the photo picker is not sufficient. A search result also mentions a video demonstration; I did not see that on the policy page itself. Enforcement has been in force since 22 January 2025 (extensions ended 28 May 2025). https://support.google.com/googleplay/android-developer/answer/15800983
- **Users who refuse:** the app must make "a reasonable effort to accommodate users who do not grant broad access".
- **`MANAGE_EXTERNAL_STORAGE`:** permitted uses "include file managers, backup and restore apps, anti-virus apps, and document management apps". "Media Files access" is listed as an invalid use, with MediaStore named as the alternative. It needs the Permissions Declaration Form and approval. A photo app should not request it. https://support.google.com/googleplay/android-developer/answer/10467955
- **F-Droid:** the inclusion policy has no rules about specific permissions. It requires free software, a build from source with a free toolchain, and no Google Play Services, Firebase or proprietary tracking or ad libraries. Problems are labelled as anti-features. https://f-droid.org/docs/Inclusion_Policy/

### 8. Per-app data usage

- **`TrafficStats.getUidRxBytes(Process.myUid())` and `getUidTxBytes`:** no permission needed. They count all interfaces, not mobile only, and reset at every reboot. From Android 7.0 they work only for the calling UID. There is no per-UID mobile-only counter in this class. https://developer.android.com/reference/android/net/TrafficStats
- **`NetworkStatsManager`:** "By default, apps can only obtain data about themselves." From Android 7.0 (API 24) the app's own usage needs no permission; `PACKAGE_USAGE_STATS` is only needed for other apps or `querySummaryForDevice`. https://developer.android.com/reference/android/app/usage/NetworkStatsManager
- **Mobile bytes of the own app:** `queryDetailsForUid(ConnectivityManager.TYPE_MOBILE, null, start, end, Process.myUid())`. From Android 10 (API 29), `subscriberId = null` returns usage for all mobile networks. Buckets are "in the order of hours", so this is not a live counter, and the call can take seconds.
- **Metered split:** `querySummary` returns buckets split by `getMetered()` (API 26) and `getRoaming()` (API 24). https://developer.android.com/reference/android/app/usage/NetworkStats.Bucket
- **Not confirmed:** whether `querySummary` (the non-UID form) returns the own UID without the permission on all versions (`queryDetailsForUid` is the documented safe path), and how long the history is kept.
- **Simplest reliable option (my suggestion):** count uploaded bytes in the app and record whether the network was metered at the time.

### 9. ThumbHash and BlurHash

| | ThumbHash | BlurHash |
| --- | --- | --- |
| Size | Binary; the demo hash is 21 bytes; no maximum stated | "20-30 characters" of text at the usual 4×3 components |
| Licence | MIT | MIT |
| Extras | Encodes aspect ratio and alpha, more detail and better colours (author's claim) | Number of components is configurable |
| Rust | In the official repository | Third-party crate, also as WebAssembly |
| TypeScript / JavaScript | JavaScript in the official repository | TypeScript encoder and decoder in the official repository |
| Python | Third party only: `thumbhash-python`, `thumbhash-py`, `fast-thumbhash` (bindings to the Rust crate) | Official binding of the C encoder, plus a pure-Python port |
| Kotlin / Java | Java in the official repository | Kotlin decoder for Android in the official repository |

- The ThumbHash page says a BlurHash is "roughly the same size as a ThumbHash encoded using base64".
- I did not check the licences or maintenance state of the individual Python packages.
- Sources: https://github.com/evanw/thumbhash, https://evanw.github.io/thumbhash/, https://github.com/woltapp/blurhash, https://pypi.org/project/thumbhash-python, https://pypi.org/project/fast-thumbhash/

### 10. Storage of a WebView on Android

This section has the weakest evidence; I found no primary Android or Chromium document that settles eviction for the WebView.

- **Can the system evict it:** not confirmed either way.
  - Chromium's quota system in general evicts IndexedDB and Cache data of the least recently used origin under storage pressure.
  - Capacitor's guide says "the OS will reclaim local storage from Web Views if a device is running low on space", and that IndexedDB on Android can be protected with the persistence API. https://capacitorjs.com/docs/guides/storage
  - A Chromium thread from 2017 says `navigator.storage.persist()` was not supported in the WebView; a 2025 question on whether that changed has no answer I could find. https://groups.google.com/a/chromium.org/g/chromium-discuss/c/AWMgYFD_gJs
- **Certain losses:** the user's "Clear storage" in the app settings, an uninstall, and `WebStorage.deleteAllData()`. https://developer.android.com/reference/android/webkit/WebStorage
- **Origin change:** web storage is separated by origin (scheme, host and port). If the page moves from one origin to another, the new origin starts with empty IndexedDB and localStorage; the old data stays on disk but is unreachable. This follows from the web's same-origin rule; I did not find it stated for the WebView.
- **Plan consequence:** keep anything that must not be lost (upload queue, backup state, account) in native storage such as SQLite or files, reached through the Kotlin plugins. Treat IndexedDB and localStorage as a cache, and keep the WebView origin fixed across versions. Call `navigator.storage.persist()` and check its result on a real device before relying on it.

## Not checked

- Whether Android decodes the RAW files of phones (DNG) well enough for a preview. Task 5.2.
- How fast a timeline of 50,000 photos of the gallery is on the Redmi A3. Task 3.1 of `mobile-app` is still open.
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
