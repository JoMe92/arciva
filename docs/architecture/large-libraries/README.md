# Arciva with 50,000 and 200,000 photos

**Architecture report · 29 December 2026 · Analysis of `develop`**

[Original tasks T00–T15](threads.md) · [Stack comparison, refactoring and T16–T21](stack.md) · [Architecture and API design](design.md) · [Measurements and device tests](measurements.md)

## Recommendation

The first row of photos should be usable immediately. Anyone who then jumps to the end of the library should get the last photos directly. The grid already draws only tiles near the screen. To support navigation, Arciva also loads a list of every remaining file shortly after opening the library. With 200,000 photos, this second phase transfers **6.66 MB for positions, times and types alone**, before the thumbnails at the destination of a jump.

I recommend two steps. First, reduce the work in the existing flow, particularly date calculations on the client, deep SQLite queries on Android and repeated queries for the first page. In parallel, measure how long it takes for a photo to appear on screen. Then, for large unfiltered server libraries, test whether a small overview of positions and loading specific ranges on demand meet the agreed targets. Keep the existing path available for small lists and views that the new path does not yet support.

**First tasks and current status**

| Thread | First deliverable | Why now |
| --- | --- | --- |
| [T01](threads.md#t01-build-a-repeatable-baseline) | Measure from input to visible pictures the same way on every device | Separate server wait, transfer, client work and drawing the pictures |
| [T02](threads.md#t02-determine-the-date-scale-without-a-full-array-of-dates) | [Implemented](stack.md#client-changes). Check on devices in T01 | One small change shared by browsers, desktop and phones |
| [T03](threads.md#t03-read-the-local-android-list-without-a-growing-offset) | Continue reading local blocks from the last key | Large effect in the isolated SQL test, no new API needed |
| [T00](threads.md#t00-agree-on-behaviour-and-interfaces) | Specification and sample data for loading by position | Let work on the server, grid and selection proceed independently later |

If capacity permits, bring forward T04 for the first server response and T05 for thumbnails. The analysis of filter values in T12 can also start immediately. The other tasks depend on the measurements and platform.

## What the measurements show

We used a Raspberry Pi 5 with SQLite and synthetic photo data while the machine was under heavy concurrent load. We measured `6a47146fd`. The subsequent change on `develop` up to `513ca81f5` affects, among other things, how Android detects changes to removed photos. The queries measured here and the server and web paths stayed the same. See the [method](measurements.md) for details and limitations.

| Transfer in the actual list format | 50,000 files | 200,000 files |
| --- | ---: | ---: |
| First 100 entries, gzip | 8,157 B | 7,985 B |
| First 100 entries, uncompressed | 54,287 B | 54,014 B |
| Compact list from position 100 | 1,663,436 B | 6,663,438 B |
| Transfer time alone for the remainder at 10 Mbit/s, calculated | 1.33 s | 5.33 s |
| Transfer time alone for the remainder at 100 Mbit/s, calculated | 0.13 s | 0.53 s |

The last two rows use `bytes × 8 / bit rate`. They assume full usable bandwidth, with no protocol overhead or other users. **The estimate of 5.33 seconds covers only the transfer of the remaining list.** The first pictures may already be visible. Meanwhile the second response competes for bandwidth, CPU time and memory. Pairs and project membership can increase the response size. A proxy may compress it further.

### On the server

Medians in milliseconds. Elapsed time includes waits due to other running processes. Process CPU time gives a better comparison of computational work. Both figures come from the same five measurements per request. [Individual values as CSV](results.csv).

| Request | 50k elapsed | 50k CPU | 200k elapsed | 200k CPU |
| --- | ---: | ---: | ---: | ---: |
| First 100 entries | 283.2 | 77.2 | 725.1 | 139.9 |
| Compact list from 100 | 902.6 | 341.0 | 2,811.0 | 1,268.9 |
| Count only | 51.2 | 19.2 | 68.8 | 38.4 |
| 100 entries from 90% by offset | 240.5 | 145.1 | 1,383.3 | 461.0 |
| At least four stars | 754.8 | 338.4 | 3,287.0 | 1,584.3 |
| Search for “canon” | 178.4 | 94.5 | 600.8 | 214.8 |
| Search for “zebra”, no matches | 45.1 | 38.7 | 344.6 | 98.2 |
| Overview of years | 113.5 | 88.5 | 1,374.3 | 325.2 |
| Filter values (facets) | 1,382.7 | 311.9 | 5,102.6 | 1,987.6 |
| Changes with no new photos | 45.1 | 32.6 | 195.7 | 34.1 |

At 200k, the first page took between 509 and 1,312 ms. The machine was too busy to infer performance at idle. The compact list used about nine times the process CPU time of the first page at 200k. **Filter values were the most expensive single request measured, at around two CPU seconds.** They are normally outside the opening path when the filters are closed. T12 can therefore profile the queries for cameras, lenses and recognised things separately starting now. The star rating query is the next candidate.

The offset request at 90% simulates a possible alternative. In the current flow, a jump after the compact list loads requests details for visible IDs. Actual scrolling time remains to be measured separately.

### On the client

Medians in milliseconds for the isolated TypeScript functions under Node on the same Pi. The test excluded browsers and phones. The first 100 photos had already been read.

| Work after receiving the compact list | 50k | 200k |
| --- | ---: | ---: |
| Parse and unpack | 47.2 | 457.1 |
| Combine and group | 112.4 | 653.6 |
| Date scale with a full array | 268.7 | 703.0 |
| Date scale with dates produced on demand, experiment | 11.1 | 58.3 |
| Total with the full array | 440.3 | 1,402.1 |

The total is the median of the sums per run. Adding the individual medians gives a different result. The [scale function](../../../frontend/src/shared/dateScale.ts) can stop as soon as the time span is large enough. In this baseline its caller first produced dates for all tiles. A generator produced the same label. The [follow-up](stack.md#client-changes) measures the implementation with a date accessor in a separate experiment. Even if it works well in the browser, unpacking, grouping and the number of objects still grow in proportion to library size.

### On the phone

In the [local SQLite experiment](measurements.md) with 200k entries, the time for a complete pass dropped from **3.84 s to 0.53 s** with the same index. That saves about 86% of the time for this step. At 50k the figures were 374 ms and 134 ms. We measured the SQL sequence with Python on the Pi, without Android or its native bridge. One important point for the redesign is that even the faster variant still needs 41 calls for a complete 200k list.

An [earlier Arciva device test](../../../openspec/changes/phone-photos/tasks.md) with 50,000 generated photos on a Redmi A3 reported 17 ms per frame at the median, 50 ms at the 95th percentile and 2.3 to 2.8 s for all pictures to appear after a jump. Another run documented there took 16.5 s to read the gallery and a further 7.6 s to compare it with the library while the app was closed. These operations are separate from opening the library. T05 covers the jump and T14 covers backup.

## Where the work happens today

| Stage | Current code | Implications for the redesign |
| --- | --- | --- |
| Opening | [pages.ts](../../../frontend/src/app/pages.ts) starts login, page code and initial data early. [hub.ts](../../../frontend/src/shared/api/hub.ts) uses 100. | Preserve concurrency and avoid an extra required request before the first picture. |
| First page | [hub.py](../../../backend/app/routers/hub.py) chooses different paths by filter. [library_lists.py](../../../backend/app/services/library_lists.py) counts even for the first page. [library.py](../../../backend/app/services/library.py) loads project, pair and rating information. | A limit of 100 still leaves the work of finding the total and the rating threshold. T04 measures each part. |
| Loading more | [ImageHubBrowser.tsx](../../../frontend/src/features/hub/ImageHubBrowser.tsx) automatically requests the next page. With at least 5,001 matches left, it receives the entire remainder in compact form. | Someone who only opens the newest photo may already have requested the full list. |
| Packing | [compact_list](../../../backend/app/services/library_lists.py) reads all sorted rows before slicing. UUID, time and type take 16 + 8 + 1 bytes before Base64. [main.py](../../../backend/app/main.py) excludes `/compact` from gzip. | Even a large `cursor` leaves the query unbounded. |
| Grid | [lightPhotos.ts](../../../frontend/src/features/hub/lightPhotos.ts) creates one object per entry. [utils.ts](../../../frontend/src/features/hub/utils.ts) builds tiles and pairs. Only [drawing](../../../frontend/src/features/hub/components/VirtualizedAssetGrid.tsx) is already limited to the visible area and some rows ahead. | Bound the data held and sorted as well. Keep the current batching of details as a baseline, with up to 100 IDs, two concurrent requests and a 30 ms collection period. |
| Android | [lists.ts](../../../frontend/src/shared/library/lists.ts) combines local and remote data. The local compact list uses [allRows](../../../frontend/src/shared/library/library.ts) in steps of 5,000, then slices and packs again. | First avoid growing offsets. Then limit how many rows cross from SQLite to the WebView. |
| Single project | [ProjectWorkspace.tsx](../../../frontend/src/features/workspace/ProjectWorkspace.tsx) can show 200 files first and then requests the entire project list if the first page was full. | Benchmark a library of many small projects and a single project with 50k files separately. |
| Changes | [libraryUpdates.ts](../../../frontend/src/features/hub/libraryUpdates.ts) applies small changes. With more than 400 IDs it invalidates lists. | Prevent repeated full loads during import. Preserve the displayed photo and local changes. |

## Which work helps each system?

| System | First priority | What to check separately |
| --- | --- | --- |
| Android app | T03, T05, T11 | Local SQLite file, native bridge, pictures during backup, mixed associations and offline changes |
| Phone browser, iPhone, iPad | T02, T05, T08, T10 | WebKit or Chrome, limited memory, changing networks, rotation and return from the background |
| Desktop browser | T02, T04, T08, T10 | Direct links, network, filter changes, memory after many jumps and tabs |
| Windows desktop | T01, T02, T04, T05 | WebView2 against Edge on the same local backend. Separate local database, storage and window startup. |
| Linux desktop | T01, T02, T04, T05 | Qt window against a regular browser, x64 and ARM64, SQLite on local storage |
| Linux server, Pi, Docker | T04, T06, T07, T12 | SQLite and PostgreSQL, several clients, background jobs and slow storage for originals |

The shared React grid offers the broadest opportunity. The Android app also has a local data path. On Windows and Linux the same computer may run the browser, API and background work together. On a server several devices share the same CPU and preview storage. Total time and cost per device matter more for the decision than a single average.

## Acceptance targets

**Existing requirements.** The [library specification](../../../openspec/specs/photo-library/spec.md) sets a server time of 200 ms for the first page at 5k and 30k on the Pi 5. At 300k the first photos should be visible after about one second, with the remainder following in a single compact request. At 60k, counting or listing a page with at least four stars has a three-second limit. The [project specification](../../../openspec/specs/project-photo-list/spec.md) requires the full list of 5,000 photos in under half a second. The 50k and 200k runs leave these acceptance tests open.

**Proposed additional targets.** Calibrate these in T01 with real thumbnails and an otherwise idle reference device. Apply them separately per platform and size for repeated navigation with the application running and server ready. Start the first series with an empty image cache. Report application startup and warm reopening separately.

| Metric | 50k | 200k |
| --- | ---: | ---: |
| First 100 entries, Pi 5, SQLite, p95 | ≤ 200 ms | ≤ 300 ms |
| First sharp row, LAN, p75 | ≤ 0.8 s | ≤ 1.0 s |
| 90% of initially visible tiles sharp, LAN, p95 | ≤ 1.5 s | ≤ 1.8 s |
| 90% after jumping to a destination, LAN, p95 | ≤ 1.2 s | ≤ 1.5 s |
| First row at 10 Mbit/s and 80 ms RTT, p75 | ≤ 1.5 s | ≤ 1.8 s |
| List and navigation data in the first 10 s without input, excluding image files | ≤ 150 kB | ≤ 150 kB |
| Tiles retained per active view in the pilot, excluding explicit selection | ≤ 1,024 | ≤ 1,024 |
| Rendering while scrolling on the Android reference device, p95 frame time | ≤ 33 ms | ≤ 33 ms |

The last budget aims for smoother scrolling on less powerful devices. The data and tile limits apply to the new pilot. Match counts, keyboard navigation, dates, selection, edits, account isolation and returning to the right photo must remain correct throughout. Block release on data loss, incorrect associations, silent partial actions or reduced image quality.

## Decision and sequence

1. **Improve the existing flow.** Run the comparisons in T01 to T05. Treat T14 separately from foreground work. T00 defines when a partially loaded list is sufficiently known to count as complete.
2. **Measure again.** If the wait on a platform is mainly for thumbnails, finish T05 first. If the automatic remainder exceeds the bandwidth, memory or responsiveness budgets, start the pilot in T06 to T10. If opening filters is slow, bring forward the analysis in T12 in parallel.
3. **Pilot the server library.** Enable only the simplest complete view first. Direct jumps, selection and concurrent import are release criteria. Address the existing requirement to load the remainder in exactly one request through an OpenSpec proposal before switching. This report changes no specification.
4. **Extend selectively.** T11 covers Android, T12 filters and T13 large projects. T15 decides per platform and view. Retain the current path for rollback until equivalent results and stable timings have been demonstrated.

For the first handoff, use the [copyable prompt with the relevant ID](threads.md#hand-off-a-task). The [technical design](design.md) covers alternatives, shared contracts, database options and rollback. The [measurement record](measurements.md) explains the figures and the device checks still outstanding.
