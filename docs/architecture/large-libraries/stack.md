# Where native code helps a large library

[Performance report](README.md) · [Device tests](measurements.md) · [Tasks T00–T15](threads.md) · [New tasks T16–T21](#refactoring-tasks)

29 December 2026. Follow-up to the original report. Baseline `develop` at `7311b21b7`. The comparison uses the same checkout with the two changes described below. The Rust encoder and the database experiment are research prototypes.

## Decisions for the next iteration

1. **Keep the Python service.** The existing FastAPI and SQLAlchemy service already coordinates account checks, job leases, project rules and schema updates. The Android app answers local requests itself. A server rewrite leaves browser work, Android queries and the size of the second response unchanged.
2. **Remove work first.** This change implements [T02](threads.md#t02-determine-the-date-scale-without-a-full-array-of-dates) in the library and projects. It also avoids two scans when the server has no pairs or project membership to mark, and one temporary byte copy per NumPy array. All fields, positions and sorting rules are preserved.
3. **Keep Rust as the first choice for a new CPU-intensive component.** The most promising candidates have a large, stable batch of input, little interaction with Python and a measurable effect on a complete operation. Packing the remaining list is a candidate with a limited useful life if the [window design](design.md) succeeds. Measure the database read and the cost of the new API before committing to another implementation.
4. **Use C or C++ through established libraries** for a required codec, inference provider or device API. A new implementation of the list in either language would need another build, memory ownership rules and platform tests. No measurement here establishes a speed advantage of C, C++ or Rust over one another.
5. **Protect interactive work during imports.** Limit background work across processes and libraries. Run fewer concurrent jobs when each already uses multiple cores. Give a visible image priority over prefetch, bulk export and analysis. Keep the existing decoder isolation and helper protocol.

## Client changes

In [the hub](../../../frontend/src/features/hub/ImageHubBrowser.tsx) and [a project](../../../frontend/src/features/workspace/ProjectWorkspace.tsx), `map` used to compute *every* date before [scaleOf](../../../frontend/src/shared/dateScale.ts) could exit. The caller now supplies the photo sequence and its date function. [LightPhoto](../../../frontend/src/features/hub/lightPhotos.ts) can avoid formatting the remaining timestamps. A span over 367 days proves that the coarsest scale applies. Inspect every photo when necessary. In particular, two endpoints can agree while an imported photo in the middle changes the result. Camera wall time, import time, chosen periods and accessible names keep their existing meanings.

| Synthetic hub timeline | Dates read before → after | Median elapsed before → after |
| --- | ---: | ---: |
| 50k, 14 years | 50,000 → 3,590 | 74.27 → 6.54 ms |
| 200k, 14 years | 200,000 → 14,354 | 286.97 → 26.14 ms |
| 50k, one hour | 50,000 → 50,000 | 82.86 → 82.26 ms |
| 200k, one hour | 200,000 → 200,000 | 367.46 → 330.02 ms |

The largest gain here, about **261 ms at 200k**, applies to the scale calculation after the list is available. The first page, image downloads and rendering were outside this test. The one-hour case still scans all entries. The exact count for a mixed library depends on order and dates. The project path uses the same function with another date accessor and has no separate timing.

## Server experiments

[The server](../../../backend/app/routers/hub.py) returns 100 detailed entries on the usual first request. For a long list the client then asks for `/v1/image-hub/assets/compact?mode=all&cursor=100`. [The service](../../../backend/app/services/library_lists.py) reads all matching rows in order, gathers pair and membership information, passes the remainder to `_pack` in a thread and serialises the model as JSON. The compact response is still **1,663,436 B at 50k and 6,663,438 B at 200k** in the generated libraries. At 10 Mbit/s the latter takes at least 5.33 s to transfer without further compression. This explains the priority of limiting how much data the client asks for.

### Same input rows, different encoders

Median elapsed milliseconds for SQLAlchemy rows already in memory. The last two rows each complete **two** independent packing jobs on the same read-only input through a warmed executor. All others complete one. The linked case marks every tenth position with a pair ID and every fourth as a project member. These synthetic marks exercise the encoding only.

| Operation | 50k | 200k |
| --- | ---: | ---: |
| Previous Python and NumPy | 46.31 | 178.11 |
| Updated Python and NumPy | 37.64 | 150.34 |
| Experimental Rust via PyO3 | 16.74 | 67.46 |
| Previous Python with both sets populated | 51.32 | 222.77 |
| Updated Python with both sets populated | 50.95 | 222.49 |
| Updated Python, two jobs in sequence | 74.26 | 302.41 |
| Updated Python, two jobs concurrently | 74.51 | 302.31 |

At 200k the simple change saves about 28 ms here when both sets are empty. With both populated, the difference is too small to draw a conclusion. The two-job result provides no throughput case for more Python threads on this workload. It says nothing about parallel I/O, image decoding or other CPUs.

The prototype takes the same SQLAlchemy rows through PyO3, including reading each Python field. It parses fixed-width SQLite timestamps and hexadecimal IDs, builds little-endian times and kinds, encodes three buffers, and returns the same Pydantic response fields. It releases the GIL only for Base64. It covers the generated, unlinked data. It has no production handling of other date formats, malformed values, PostgreSQL, pairs or membership. Holding the GIL through the row loop may delay other requests. Measure that explicitly before adopting it.

### Complete compact request

Each variant served the same ASGI request against the same SQLite database. Every response body matched byte for byte. Times are medians in milliseconds. The CPU columns measure process time inside `_pack` during those requests. They are included in the request, and are a different experiment from repeated calls on already resident rows.

| Variant | 50k elapsed | 50k pack CPU | 200k elapsed | 200k pack CPU |
| --- | ---: | ---: | ---: | ---: |
| Previous | 331.53 | 79.73 | 1,136.38 | 266.82 |
| Updated Python | 300.89 | 60.34 | 1,102.60 | 221.79 |
| Experimental Rust | 273.02 | 24.79 | 932.44 | 88.21 |

The observed 200k median fell by **3.0%** with the Python change. The prototype was **15.4%** below the updated Python median for the whole request. At 50k the corresponding differences were 9.2% and 9.3%. Runs overlap, particularly for the smaller Python change. The machine was shared. These are exploratory results, with no claim of a stable improvement in tail latency. At 200k the updated encoder accounted for roughly a fifth of process CPU in this run. Replacing it leaves the database read, row objects, JSON and transfer in place.

### A faster query path that failed a correctness test

In a separate series we timed `execute` through `.all()` for the ordered four-column query, including driver work, fetching and construction of rows. With the current session, that stage used **685 ms of 917 ms** median process CPU at 200k. About 482 ms fell between SQLAlchemy's cursor events, including buffering in the async driver. The other work deserves investigation. These medians come from a different run, so compare only within the table below.

| 200k, updated Python | Request elapsed | Row read CPU | Cursor event interval CPU |
| --- | ---: | ---: | ---: |
| Normal session | 916.61 ms | 685.34 ms | 481.75 ms |
| Direct connection, rejected | 839.43 ms | 582.25 ms | 479.84 ms |

The direct connection gave the same bytes on the clean dataset. Then we placed one synthetic photo in the trash in an uncommitted transaction. At 50k the session returned 49,999 photos. The direct connection returned 50,000 **including the deleted photo**. We rolled the transaction back. [The session hook](../../../backend/app/models.py) applies visibility rules for assets and removed links. A raw connection misses the hook, and [automatic flushing](https://docs.sqlalchemy.org/en/21/orm/session_basics.html#flushing) must also be considered. Keep the session path. Tests must include deleted data even in a speed comparison.

### How to repeat the measurements

[All seven samples per variant](stack-results.csv) include elapsed and process CPU times in milliseconds, in acquisition order within each variant. See [the original measurement plan](measurements.md) for generation and hardware. This follow-up ran on a shared Raspberry Pi 5 with 16 GB, Linux ARM64, NVMe, Node 22.23.2, CPython 3.12.16, NumPy 2.5.5 and SQLAlchemy 2.1.10. Arciva's own extension was a development build and the experimental encoder a release build with PyO3 0.30.1, chrono 0.4.42 and base64 0.22.1. The timed compact path uses no image processing. No physical Windows or Android runs, network, browser paint, PostgreSQL, actual photo decoding or controlled cold starts are included.

- **Dates.** Under `TZ=Europe/Berlin`, construct one `LightPhoto` per tile, newest first, uniformly spanning 14 × 365.25 days or one hour back from 26 November 2026 at 12 UTC. Give every 50th item the import bit. Alternate the old eager and new projected calls, with explicit GC before the timer. Drop two warm-ups. Verify equal scales. Count reads separately.
- **Pack.** Use four SQLAlchemy columns from in-memory SQLite in insertion order, skip 100 rows, supply 32-digit hex IDs and microsecond timestamps, every 50th missing a capture date. Repeat JPEG, RAW, mp4, JPEG, JPEG. Run each variant nine times, reversing order each round. Discard two warm-ups. Check all fields against the original, also for pairs or membership alone in Python.
- **HTTP application.** Use fresh [benchmark_library](../../../backend/tools/benchmark_library.py) data, refresh statistics, use the test user and local queue as in experiment A. Replace only `_pack` in the test process. Rotate the three variants over eight rounds, discarding the first. Time from before `client.get` to complete response under ASGITransport. The row-read test alternates the order of the two executors with the updated encoder. Use `perf_counter_ns` and `process_time_ns` on Python, `performance.now` and `process.cpuUsage` on Node. Seven observations are too few for a release p95.

## Architecture by responsibility

| Responsibility | Recommended boundary and reason |
| --- | --- |
| API, access, metadata, queues | Keep FastAPI, SQLAlchemy and Python. Share query construction, account predicates, visibility and revision handling. Use the existing [one-server and helper protocol](../adrs/ADR-0013-one-server-with-helpers.md) for expensive independent jobs. A second service for each language would add a transfer of the same rows. |
| Listing, sorting, filters | Let SQLite and PostgreSQL filter and order data. Profile the actual plans for counts, stars and facets separately. The [earlier measurements](README.md#on-the-server) put facets near 2 s of process CPU at 200k when opened. Cache only with account, filter, scope and invalidation defined. Keep the [list indexes](../adrs/ADR-0014-lean-photo-list.md) covered by plan tests. |
| Images and bulk transforms | Extend [the existing Rust module](../../../native/Cargo.toml) for measured CPU work. [List JSON](../../../native/src/list.rs) already uses Rayon in chunks of 32. [The PyO3 entry points](../../../native/src/lib.rs) convert Python arguments before running detached work. Include that conversion and every output copy in benchmarks. Prefer one batch per call and a small owned buffer. |
| Codecs and inference | Retain rawpy, Pillow, HEIF and ONNX Runtime where they provide tested native implementations. Keep decoding in the [isolated processes](../adrs/ADR-0011-isolated-decoding.md). A new C/C++ library needs a specific capability or measured benefit, pinned versions, ABI coverage, ownership and error rules, crash isolation and update responsibility. Avoid a new C API between components already written in Rust. |
| Web UI and desktop shells | Keep TypeScript and the virtual grid. Bound retained data before moving work off the UI thread. A worker can take ownership of an [ArrayBuffer](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects) once. A large cloned object graph plus reconstruction can cost more than the calculation. Keep the WASM editor independent of list startup. |
| Phone | Follow [ADR-0018](../adrs/ADR-0018-local-library.md). Keep persistence and device access in the native app, query semantics in the shared interface. The local path never needs a Python runtime. If a batch transform proves expensive across platforms, isolate a small Rust library with no PyO3 or OS dependency. Test thin PyO3, WASM or JNI adapters only where the same operation is required. |

## Where to parallelise

- **Python.** [CPython 3.12](https://docs.python.org/3.12/library/asyncio-task.html#asyncio.to_thread) can move blocking work away from the event loop. Python loops still compete for the GIL. [NumPy](https://numpy.org/doc/stable/reference/thread_safety.html) releases it for some operations. Keep separate buffers per job. For native loops, [detach from Python](https://pyo3.rs/main/parallelism) when data ownership permits it. Measure the longest event-loop stall along with throughput. A process per list would require moving hundreds of thousands of row values across another boundary.
- **Database.** Keep operations that need a consistent result in one transaction. [SQLAlchemy requires a separate async session per concurrent task](https://docs.sqlalchemy.org/en/21/orm/extensions/asyncio.html#using-asyncsession-with-concurrent-tasks). [SQLite WAL](https://www.sqlite.org/wal.html) permits concurrent readers and one writer. Batch writes, keep transactions short, and end reads promptly. PostgreSQL needs separate plans and pool limits. Avoid parallel count and result requests until the snapshot and total agree during import.
- **Compute.** [resources.py](../../../backend/app/resources.py) already considers CPU affinity, container limits and memory. On a four-core Pi the defaults allow one RAW development and two rendering jobs. [Background Rayon](../../../native/src/background.rs) creates a separate pool with [automatic thread count](https://docs.rs/rayon/latest/rayon/struct.ThreadPoolBuilder.html#method.num_threads). [ONNX sessions](../../../backend/app/services/model_sessions.py) default to half the host CPU count unless overridden. They may disagree with container limits. Budget the sum of active tasks, inner threads and memory. Compare [ONNX session threading](https://onnxruntime.ai/docs/performance/tune-performance/threading.html) under simultaneous foreground and background demand.
- **Downloads and preprocessing.** Deduplicate by account, asset, edit revision and output size. Bound look-ahead, discard stale results on jumps and cancel work when possible. Keep the current user-visible priority above indexing, backup and prefetch. Use helpers for sustained independent image work when source transfer and lease time justify it.

## Platform checks

| Platform | First intervention | Evidence required |
| --- | --- | --- |
| Windows 10/11 x64 | Test the packaged local server and WebView2 together, first on SSD, then with slower media. Separate launch, database readiness, thumbnail cache and WebView work. | Trace the packaged build with [WebView2 DevTools](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/debug-devtools). Verify the native wheel, installer, upgrade, paths with non-ASCII names and operation without a GPU. Track peak working set and first sharp row. |
| Linux x64 and ARM64 | Profile [Qt desktop](../../../backend/desktop/__main__.py), browser, native server and constrained container separately. Test SQLite on local storage and PostgreSQL in its deployment profile. | Record cold/warm reads, CPU quota, RSS, throttling, storage and temperature. Benchmark with and without import. A Pi result cannot predict Windows startup. |
| Android API 26+ | [Local reads](../../../frontend/src/shared/library/library.ts) use 5,000-row blocks with increasing offsets. Start with T03. Continue in `taken DESC, id ASC` order, handling NULL and ties. Then measure [merging and repacking](../../../frontend/src/shared/library/lists.ts) and bridge traffic. | [SQLite documents the offset cost](https://www.sqlite.org/rowvalue.html#scrolling_window_queries). The earlier Pi SQL-only 200k test took 3.84 s versus 0.53 s with key-based continuation. Use [Android tracing](https://developer.android.com/topic/performance/tracing) on a low-memory device to measure frame times, memory, thermal slowdown and background upload. Test offline, mixed, account switch and reconnect. Limit [JNI crossings](https://developer.android.com/ndk/guides/jni-tips) and verify [every shipped ABI](https://developer.android.com/ndk/guides/abis) if adding native code. |
| Browser, including mobile | Address bytes and main-thread duration separately. Measure a first visit, warm navigation, filter change, jump and back navigation under LAN and throttled mobile profiles. | Test Chromium, Firefox and WebKit. Record transferred bytes, time to the first sharp row, long tasks and retained objects after five jumps. Verify selection, pairing, keyboard and memory recovery on tab resume. |

## Refactoring tasks

These work assignments can be handed to separate threads. Use the [common handoff rules](threads.md#hand-off-a-task), substituting this page and one ID. T16, T18, T19 and T20 can start independently of T00, T01 and T03. Coordinate changes to the same module before implementation. Each task delivers a measured decision even if the prototype is rejected. The thresholds below are proposed engineering criteria, subject to the [existing requirements](README.md#acceptance-targets).

### T16 Profile the ordered row read

**First priority, backend.** Extend the benchmark tool or a test-only companion with timing around the compact query, row creation, pair lookup, encoding and JSON. Keep T04 focused on the first page. Capture SQLite and PostgreSQL plans with and without date filters and stacking. Measure peak RSS and event-loop delay at cursors 100 and 90% of the list.

**Done when** a trace accounts for the time at 50k and 200k and a bounded read or fewer row allocations has been compared with the current path. Include a second account, a removed project link, a trashed photo, equal dates and no date. Preserve the session visibility rules and total. Reject a faster result that changes any ID or position. Feed the evidence to T06 and T17.

### T17 Decide on a native encoder

**After T16 and the T00 scope decision, backend and Rust.** Establish how often large compact responses will remain. If the planned windows cover nearly all such traffic, stop here. Otherwise prototype a batch function in `native/src/list.rs` behind the existing PyO3 module. Share type classification, validate timestamps including pre-1970 values and sub-millisecond rounding, and keep a Python fallback. Measure extraction under the GIL and copying separately from the detached loop.

**Done when** byte parity holds for all six buffers with empty and mixed lists, cursor offsets, timezone cases, video, RAW, pairs and membership on both databases. Compare p95 over repeated warm runs, concurrent small requests, peak RSS and Windows plus Linux packaging. Propose adoption only for at least 10% lower complete-request p95 on representative large lists with no regression in small interactive requests. Otherwise keep Python.

### T18 Coordinate background CPU and memory

**First priority, server and helper.** Record active jobs and inner threads for the API, worker, RAW pool, Rayon, ONNX and exports. Start with `backend/app/resources.py`, `backend/app/services/model_sessions.py`, `backend/worker/worker.py` and `native/src/background.rs`. Compare defaults to half and full effective core budgets under import plus browsing, on the Pi, a constrained container and Windows. Do not change global defaults in the measurement step.

**Done when** the report shows first sharp row, thumbnail p95, event-loop delay, peak RSS and images per minute at each setting. Select a cap only with a repeatable foreground improvement and an agreed throughput cost. Verify cancellation, jobs of two accounts, absent helpers and model fallback. Keep the existing operating mode as rollback.

### T19 Reduce allocations in the compact client

**First priority, client.** Profile `lightPhotos.ts` and `hub/utils.ts` on the same recorded responses as T01. Compare today's objects with typed columns plus visible objects created on demand. Only then test worker decoding with transferable buffers. Measure parse, pairing, search by ID, selection, time to first scroll and retained heap independently. Keep the experiment in a harness until T08 owns integration.

**Done when** ordering, selection, project membership, renamed IDs, date labels and late details agree after five rapid jumps and a filter switch. Report peak and retained heap on Windows WebView2, Linux and a low-memory Android WebView. Drop the worker variant if dispatch and reconstruction erase its benefit.

### T20 Separate desktop startup from library loading

**First priority, desktop.** Add opt-in timings for process start, first ready API response, first usable window, first page and first sharp picture. Start from `backend/desktop/__main__.py` and `backend/desktop/server.py`. Compare packaged Windows and Linux with a browser pointed at the same running server. Check cold and warm runs with existing thumbnails and while missing thumbnails are generated.

**Done when** the report identifies critical startup dependencies separately from network and database time. Defer one measured optional dependency in a prototype. Verify fresh install, upgrade, slow disk, database readiness, offline startup, failure messages and first use of the deferred feature. Preserve the order of necessary schema and account checks.

### T21 Measure the Android bridge after pagination

**After T03, before T11.** Instrument the date-ordered local path in `frontend/src/shared/library/lists.ts` and the SQLite plugin. Count rows, bytes, conversions, bridge calls and copies for local and mixed results. Compare bounded batches against the existing merge. Test Kotlin batch support before considering JNI. Coordinate the shared data format with T19.

**Done when** a physical low-memory phone shows the contribution of SQL, bridge, merging, thumbnails and display to a jump. Test equal and missing times, offline edits, changing IDs during upload, app resume and switching accounts. Require identical server and local contract fixtures. A shared Rust component needs a second real consumer and a measured win after conversion, ABI packaging and memory costs.
