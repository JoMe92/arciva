# Measurement record and acceptance plan

[Report](README.md) · [Tasks](threads.md)

## What we measured

We ran the tests on 29 December 2026 using a Raspberry Pi 5 Model B with four Cortex-A76 cores, 16 GB of RAM, Linux ARM64 and local NVMe storage. `develop` at `6a47146fd`, Arciva 0.55.1, CPython 3.12.16, SQLite 3.53.1 and Node 22.23.2. The machine was in concurrent use. The individual experiments guide prioritisation. The small samples cannot reliably establish the 95th percentile or performance in production.

Two separate SQLite databases generated with [benchmark_library.py](../../../backend/tools/benchmark_library.py), each with one synthetic account, a deterministic generator, 14 years of photos, 2% without a capture time, around 20% without a project and about a third with an analysis. The tests omit real image files, networking, extensive pairing, photos linked to several projects and interaction by a person. We checked a second scope separately in the local SQL experiment. Cross-account acceptance testing is still pending.

### Reproduce the datasets

After [setting up the backend](../../backend/dev-guide.md), run these commands from the repository root. They generate the same kind of data and check the first page of the standard benchmark.

```bash
base=$(mktemp -d)
python -m backend.tools.benchmark_library --photos 50000 --folder "$base/db50000" --rounds 3 --only "first page"
python -m backend.tools.benchmark_library --photos 200000 --folder "$base/db200000" --rounds 3 --only "first page"
```

**Important difference in the measured run.** The existing tool measures the first 500 records, the entire compact list and 5,000 entries at offset 150,000. The last profile is empty at 50k. The interface uses [100 initial records](../../../frontend/src/shared/api/hub.ts). If more than 5,000 matches remain, it requests the compact list from the first cursor. The analysis uses a separate driver with the same generator and ASGI connection.

An initial run using the standard tool’s changes request returned HTTP 500 at `/changes` with an empty `REDIS_URL` because the worker check expected a Redis address. For both sizes, the separate driver set `jobs.use_local_queue(LocalJobs(1))` as in local operation, without starting jobs. This measures the status of an empty local queue. The restriction above avoids that request. Each temporary database was filled once. `--photos` leaves an existing populated database in place.

### Experiment A · Server without a network

FastAPI directly via `httpx.ASGITransport`, `get_current_user` overridden with the test account and SQLite statistics prepared via `statistics.refresh()`. Six sequential calls per URL in one client. Discard the first call and take the median of the remaining five. Time from just before `client.get` to reading the complete response. No login, TCP/TLS, rendering or controlled cold start. Measure process CPU with `time.process_time_ns()` around the same call. The [measurements excluding warm-up runs](results.csv) include individual elapsed times and the CPU median. Timing includes client decompression. Read `Content-Length` and `len(response.content)` separately. The second value alone overstates network traffic for compressed responses.

| Case | Request under `/v1/image-hub` |
| --- | --- |
| Start | `/assets?mode=all&limit=100` |
| Remainder | `/assets/compact?mode=all&cursor=100` |
| Count | `/assets?mode=all&limit=0` |
| Deep page for comparison | `/assets?mode=all&limit=100&cursor=45000` or `180000` |
| Rating, text | Start with `filters={"ratings":[4]}`, `{"search":"canon"}` or `{"search":"zebra"}` as URL-encoded parameters |
| Years | `/assets?mode=date&limit=0` |
| Filter values | `/facets` |
| Empty list of changes | `/changes?since=2099-01-01T00:00:00Z` |

The deep offset is a comparison for a possible implementation. The current grid knows the positions after receiving the compact list. A normal jump then requests details by ID. The offset test therefore cannot tell us the current time for a jump. The years request includes work for the date menu. Filter values are requested only when needed.

### Experiment B · Client functions under Node

Save the two responses per collection locally. Load only the pure functions and their dependencies from the TypeScript sources at the measured revision using `node:module.stripTypeScriptTypes` in `transform` mode. Start Node with `--expose-gc` and trigger garbage collection before each run. Run nine times and discard the first two. Take the median per stage and also the median of the sums per run.

1. Read the compact response with `JSON.parse` and convert it to objects with [unpackPhotos](../../../frontend/src/features/hub/lightPhotos.ts).
2. Combine the first 100 entries already read and the remainder using `[initial, photos].flat()` and apply [groupAssetsByPair](../../../frontend/src/features/hub/utils.ts). This approximates `pages.flatMap`.
3. Run [scaleOf](../../../frontend/src/shared/dateScale.ts) once with `tiles.map(tile => photoDate(tile.primary))` and once with a generator. Alternate the order of the variants on each run. The generator only executes `yield photoDate(tile.primary)` in the loop body. The existing function decides when to stop.
4. Check for 50,000 or 200,000 tiles respectively and verify that both scales return `monthAndYear`. The example spanning many years favours early termination. A collection from a single day requires checking the entire list.

Node excludes React rendering, the browser main thread, WebView, layout and image decoding. A 100 ms script run therefore cannot establish a 100 ms stall on a phone. For later checks use [User Timing](https://developer.mozilla.org/en-US/docs/Web/API/Performance_API/User_timing) and a main thread trace. [web.dev describes the 50 ms threshold for long tasks](https://web.dev/articles/optimize-long-tasks).

### Experiment C · Reproducing the local Android SQL sequence

SQLite in memory on the Pi. The `photos` table follows [LibraryDatabase.kt](../../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/library/LibraryDatabase.kt) with the index `photosByTime(scope,state,taken)`. We copied the ID, name and MIME type from the synthetic library and calculated the time in milliseconds with `unixepoch(coalesce(taken_at,created_at))*1000`. Test IDs have 32 characters. All rows in the local scope have `state='here'` and `onServer=0`. A newer row in scope B must stay out of the results. We measured SQL and Python retrieval including collection of the IDs. The experiment excluded MediaStore, the Android file system, WebView transport and merging with a server.

[compactPhotos](../../../frontend/src/shared/library/lists.ts) calls [allRows](../../../frontend/src/shared/library/library.ts). Each full page triggers the next fetch. With 200,000 entries and 5,000 per page, that makes 40 full pages and one final empty request. Offsets of 0, 5,000 and so on through 200,000 add up to **4,100,000 positions to skip** for 200,000 rows returned. This sum describes the offsets. Physical disk accesses were not measured.

```sql
SELECT id, taken, name, type
FROM photos
WHERE scope = :scope AND state = 'here' AND onServer = 0
  AND taken <= :last_time
  AND (taken < :last_time OR id > :last_id)
ORDER BY taken DESC, id ASC
LIMIT 5000
```

Omit both time conditions for the first page. Compare against the same SELECT without the time conditions and with increasing `OFFSET`. The third variant adds an index on `(scope, state, onServer, taken DESC, id)`. Four complete passes per variant, discarding the first. All runs produced identical ID order and no result from B.

| SQL sequence, median | 50,000 local | 200,000 local |
| --- | ---: | ---: |
| Blocks of 5,000 with offset | 373.8 ms | 3,840.6 ms |
| Continue by key, existing index | 134.1 ms | 528.1 ms |
| Continue with an additional index | 128.3 ms | 506.2 ms |

Changing the query made the largest measured difference. The small difference between index variants alone does not justify a migration. Every row has a time in this experiment. Real data still needs the transition to `taken IS NULL`, continuation there by ID alone and tests for concurrent changes. The key-based query saves no trips across the native bridge here. That requires requesting smaller ranges.

### Experiment D · Jump after a known boundary

Isolated comparison on a narrow temporary SQLite table in memory. Same test data, primary key `(owner, stamp DESC, id ASC)` and table option `WITHOUT ROWID`, plus the format column. `stamp` is the capture time or import time converted to server local time. We determined the last key before the target position **outside** the timed section. We then read 100 rows in the same order with an increasing offset or the conditions from experiment C. We ran 32 repetitions in alternating order, discarded the first and compared all result sequences.

| Collection and position | Offset | Known key |
| --- | ---: | ---: |
| 50k · 25,000 | 1.914 ms | 0.109 ms |
| 50k · 45,000 | 3.229 ms | 0.110 ms |
| 200k · 100,000 | 6.946 ms | 0.112 ms |
| 200k · 180,000 | 12.536 ms | 0.108 ms |

`EXPLAIN QUERY PLAN` showed a search by `owner` or by `owner` and the time boundary respectively. The temporary pages took about 9.9 and 39.8 MB. These figures apply only to the experimental model. They exclude the costs of a continuously maintained projection, finding the rank, pairs, filters, reconciliation, details and networking. Even 12.5 ms is only a small fraction of a second. An additional table still needs to demonstrate its value in the complete flow.

## What remains before release

### Measurement points for T01 and T15

| Name | Start and end | Why measure separately |
| --- | --- | --- |
| Application startup | Process start to the first usable view | Report a one-time index migration separately from subsequent starts |
| First data | Navigation to the library until the first window has been parsed | Server, connection and JSON |
| First row | Same start to the first frame after the first visible row of photos has successfully loaded and decoded | Exclude grey spaces and blurred placeholders |
| Grid ready | Same start until at least 90% of the initially visible tiles appear at the right size | Also report the count of permanently missing pictures and errors |
| Jump | Releasing the handle or pressing End until 90% of destination tiles are visible | Count requests started and discarded during dragging separately |
| Detail | Opening a photo until the appropriate preview of that photo appears | Distinguish the already visible thumbnail from the 2048 preview |
| Response | Input to the next visible result | Changing photos, filtering, going back and selecting under load |
| Cost | Through 10 s after navigation, then after ten jumps and after ten minutes | Bytes by type, requests, peak retained windows, JS heap where available, process memory, long tasks and dropped frames |

Use `performance.mark` and `performance.measure` with anonymous stage names. Approximate picture readiness using `decode()` and the next frame, then check against the profiler filmstrip. Report failed runs and timeouts with their rates. Compare each profile with the same grid, photo selection, pixel ratio and image quality. After a position change, exclude the old range from the success count.

### Platforms

| Profile | Measure separately | Particular considerations |
| --- | --- | --- |
| Windows 11 x64 | Desktop with WebView2 and Edge against the same local service | Window startup against a direct link, SQLite and previews on SSD. [Microsoft recommends heap and process measurements](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance). |
| Linux x64 | Desktop with Qt, plus Chromium and Firefox | Identical SQLite directory in separate test copies, SSD and slower storage |
| Raspberry Pi 5 | Linux ARM64 with local SQLite, plus Docker with PostgreSQL | Test the backend separately from a browser on a second device. Compare idle, import and three concurrent clients. |
| Android | A low-end reference device such as the Redmi A3 and a current device, each with Chrome/PWA and app | Server only, local only where available, mixed operation, power saving, data saving, return from offline use, backup |
| iPhone and iPad | Safari and the web app launched from the Home Screen | Memory after backgrounding and rotation. The native iOS app is at a separate stage of development, see the [phone guide](../../user-guide/phone.md). |

**Test data and network.** Use 5k and 30k for regression, 50k and 200k for the main runs and 300k for the specification check. Alongside evenly distributed years, include a dense month and a series with identical capture times. Use a fixed set of synthetic thumbnails of different sizes, with and without edits, portrait orientation, video and RAW/JPEG. Include missing previews and slow NAS storage for originals. Test a local connection, a test LAN at 100 Mbit/s and 10 ms RTT and a throttled profile at 10 Mbit/s and 80 ms RTT. Measure actual throughput and latency. Report home network, mobile data and loopback separately.

**Procedure.** Per profile, start with five warm-up runs and at least 30 measured runs for initial comparisons. For a more reliable release decision, use at least 100 runs per critical warm profile and a separate series of fresh starts with sample size reported. Alternate old and new implementations. Give p50, p95 and error rate. A process restart, an empty image cache and cold storage are different conditions. Control only the test copy. Never clear caches system-wide. Examine read-only test queries with `EXPLAIN QUERY PLAN` on SQLite and [EXPLAIN (ANALYZE, BUFFERS)](https://www.postgresql.org/docs/current/using-explain.html) on PostgreSQL. Repeat with and without current statistics.

**Special cases.** Import 1,000 pictures while three clients jump and a fourth filters. Test after 1, 400, 401 and 2,001 changes. Then log out, switch to account B, log back in, return to the previous view, turn the device, clear the search and empty the trash only in the test collection. Deliberately delay an old response. On error, keep pictures already received, offer a retry and never imply the library is empty.

**Additional tools.** [benchmark_project.py](../../../backend/tools/benchmark_project.py) places the test block starting at file 20,000. For 50k project files, use for example `--photos 100000 --files 50000` and verify actual project size. [benchmark_search.py](../../../backend/tools/benchmark_search.py) covers search by meaning. [benchmark_load.py](../../../backend/tools/benchmark_load.py) tests concurrent previews with simulated AI waits. Both complement the test of regular text search.
