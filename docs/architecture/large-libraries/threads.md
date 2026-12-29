# Implementation tasks

[Report](README.md) · [Test setup](measurements.md) · 29 December 2026 · Measured on `develop`, `6a47146fd`

**First round.** T01 measures, T03 needs a device run, and T00 defines the contract for the redesign. T02 is implemented. See [the stack report](stack.md) for measurements and six additional tasks, T16–T21. T04, T05, the initial analysis in T12 and T14 are independent and can take available slots. Use the measurements to decide on the larger change afterwards. The numbers identify work assignments. No tickets have been opened for them.

## Hand off a task

Copy the prompt below and replace the ID. If the documentation is still waiting to reach `develop`, include the following extra instruction in the same repository.

> If the report is missing locally, read the files using `git show origin/docs/large-library-performance:docs/architecture/large-libraries/threads.md` and the equivalent for `README.md`, `design.md` and `measurements.md`. Continue to use the current `origin/develop` for implementation.

> Work on **T03** from `docs/architecture/large-libraries/threads.md` for Arciva. Read the task, common requirements, report and linked specifications. Start on a separate branch from the current `origin/develop`. First check what has already been done and whether the prerequisites are in place. Work only on this task. Provide the evidence, tests and handoff it calls for. Do not start further threads.

**Common requirements.** Follow `AGENTS.md`, the [rules](../../Agents.md) and [conventions](../../contributing/conventions.md). Use only synthetic data and processes you start yourself. Never open a production library. For data access, include account B with overlapping data as a negative test. Every query, revision, queue and cache belongs to the account or local scope. Never change originals or pending edits to speed up a test. Translate UI texts. For UI changes, check the relevant rules by [number](../../design-system/rules.md) and test small and large screens.

**Handoff per thread.** Report the branch, commit, changed files, test commands and results, device and data volume, before and after results for the same profile, unmeasured cases, rollback and outstanding dependencies. Include example data with contract changes. When in doubt, extend the existing behaviour tests with the specific case. A speed gain with different matches, a changed order or lower image quality does not count.

## Dependencies and responsibilities

| Task | Start after | Deliverable for other threads |
| --- | --- | --- |
| T00 Contract and specification | Now | Test scenarios, example data and versions for everyone |
| T01 Measurements | Now | Repeatable baselines, load profiles and analysis |
| T02 Timeline | Implemented | Check on devices in T01 |
| T03 Android local list | Device check remaining | Key-based continuation for the local compact list |
| T04 First page | Now | Breakdown of SQL costs and a targeted fix if supported by evidence |
| T05 Thumbnails | Now | Measurement and targeted prioritisation in the grid |
| T06 Database | T00, T01, T04 | Ordered windows, anchors and a consistent revision |
| T07 Server contract | T06 | Tested API path, still disabled |
| T08 Grid | T00, T02 | Windows and navigation, initially with test data |
| T09 Selection | T00 | Selection contract and server-side resolution, initially isolated |
| T10 Updates and integration | T07, T08, T09 | Pilot for the unfiltered server library |
| T11 Local and mixed views | T03, T10 | Android with and without a connection |
| T12 Filters | Analysis now, integration after T07 and T10 | Enable frequently used filters individually based on measurements |
| T13 Large projects | T10 | Separate pilot for the workspace |
| T14 Android backup | Now | Less background load, separate measurements |
| T15 Acceptance | T01, T05, T10, then for each extension | Decision per platform and path |

Dependencies refer to integrated commits. With the example data from T00, T08 and T09 can work alongside T06. T07 owns the new read routes and T09 the action routes. Only T10 connects these parts in `ImageHubBrowser.tsx` and registers the capability on the server. T11 then owns the local mediation layer. T12 and T13 can work independently after T10. Integrate changes to the shared schema or API index one at a time. Integrate T04 before T06 and T02 before T08. If time is short, prioritise T00 through T05 and the decision after the first measurement series.

## T00 Agree on behaviour and interfaces

**Task** — Write an OpenSpec proposal called `windowed-library` with design, tasks, contract examples and specification deltas. No production code. Explicitly address the switch from loading the full remainder to navigating by exact position. Compare with [photo-library](../../../openspec/specs/photo-library/spec.md), [photo-grid](../../../openspec/specs/photo-grid/spec.md), [project-photo-list](../../../openspec/specs/project-photo-list/spec.md), [app-delivery](../../../openspec/specs/app-delivery/spec.md) and the [phone contract](../../../openspec/changes/phone-photos/contract.md). Once an architecture decision is made, record it in an ADR.

**Acceptance** — Machine-readable examples for opening, middle, end, empty list, finding a position by ID, stale revision and older servers. A reference list with equal timestamps, missing capture time, daylight saving time change, RAW/JPEG across a page boundary, two project associations, a photo outside any project, trash and account B. Specify order, visible tiles, file count and action targets for each case. Include a separate case with 200,000 photos on one day. Record outstanding decisions before T06.

## T01 Build a repeatable baseline

**Task** — Extend `backend/tools/benchmark_library.py` or add a standalone tool alongside it. Create **separate empty directories** for 50k and 200k. Verify the actual collection size on reuse. Set up the empty local worker status test without Redis. Implement the profiles and measurement points in the [measurement plan](measurements.md). Put UI measurement in a separate test tool. Send no production telemetry.

**Acceptance** — JSON or CSV with revision, platform, cache state, time per stage, compressed and decoded bytes, status, matches and sample count. First call with `limit=100`, remainder from 100, destination at 90%, date, search, rating, details by ID, import and reopening. At 50k the jump must land within the results. Report image time as unknown if test images are missing. Run a small deterministic functional check in CI and document the long run separately.

## T02 Determine the date scale without a full array of dates

**Implemented** in the hub and project workspace. Both pass a date accessor to `scaleOf`, which reads dates on demand. [Results and remaining device checks](stack.md#client-changes).

**Acceptance** — Count getter calls in a test of a multi-year sequence that stops early. Also check dates on the same day, an import date in the middle of the list, invalid dates, a manually selected year and lists covering just one month. Preserve labels and screen reader output. Measure the stage separately in the 200k run. A full pass is acceptable when all photos were taken on one day.

## T03 Read the local Android list without a growing offset

**Task** — Only in the local date-ordered branch of `frontend/src/shared/library/lists.ts`, replace the query in `compactPhotos` with a specialised iterator. Keep `library.ts::allRows` available for other queries. Continue in `taken DESC, id ASC` order. Explicitly handle NULL times as the last group. Respect Android 8 SQL syntax and the binding limits in `rows.ts`. Change `LibraryDatabase.kt` only after a second test with and without an extra index.

**Acceptance** — Verify the same order, times, bits, memberships and pairs byte for byte or after decoding for 0, 4,999, 5,000, 5,001, 50k and 200k local photos. Test all timestamps equal, NULL, scope switch, cancellation, upload with an ID change and changes between two blocks. Restart on a revision change. Measure the number of bridge calls and elapsed time separately. An Android run is still required after the Pi experiment. T11 will later limit loading to the visible area.

**Implementation and follow-up.** [The compact list](../../../frontend/src/shared/library/lists.ts) now resumes after the last date and ID. It streams blocks into the final columns, checks cancellation and retries once on a local revision change. Project links still determine the order in projects. [SQLite tests](../../../frontend/src/shared/library/__tests__/compact.test.ts) exercise date boundaries, scope, cancellation and mixing with the server.

On the shared Pi 5, compare `86ecb0613` with this implementation. Run Node 22.23.2 with in-memory SQLite, the Android photos table and time index, 2% videos and three images per timestamp. Read the local list in `all` mode starting at cursor 100. Alternate the order over three runs. Median process CPU for producing the compact response fell from 1,061 to 557 ms at 50k and from 6,215 to 1,908 ms at 200k. The response bodies matched byte for byte. The number of SQL calls including the count went from 12 to 11 and 42 to 41. Most of the gain comes from doing less work per call. This test substitutes SQLite for the native bridge.

**Next handoff.** Repeat on Android with the actual bridge. Include screen time to a usable first grid, mixed accounts, project order and changes during uploads. The client now indexes tiles for navigation and yields during unpacking. At 200k a separate Node run took 541 ms of CPU to unpack and group, up from 502 ms, while 21 lookups near the end fell from 368 ms to under 1 ms combined. These are medians of five runs after warm-up. T19 should measure retained memory, pauses during grouping and first scroll on devices. The complete compact list still grows with the library.

## T04 Break down the first server response and details

**Task** — Use SQLAlchemy events only in tests to separate the time spent in `newest_page`, `library_json`, `pick_limit`, links, pairs and serialisation. Start in `backend/app/services/{library_lists,library,photo_suggestions,pairing}.py`. Compare the first 100 photos and 100 details requested by ID, with and without ratings and with and without stacking. Collect the SQLite and PostgreSQL query plans separately.

**Acceptance** — Identify the most expensive repeated work. Only apply a fix supported by profiles, such as a counter or histogram maintained on writes per account. Avoid a global expiring cache for rating thresholds. Test after import, status change, trash, restoration and rating. If there is no measurable gain, deliver only the profile and regression test. Protect existing 5k and 30k targets.

## T05 Reduce the time to a sharp grid

**Task** — Examine `frontend/src/shared/imageQueue.ts` under load alongside three other files under `frontend/src/`, namely `shared/components/GridPicture.tsx`, `shared/hooks/useFastScroll.ts` and `features/hub/components/AssetTile.tsx`. Record network wait, server response, decoding and display separately. Check existing size selection and private versioned URLs. If contention is demonstrated, schedule visible pictures before prefetches, discard stale pending requests and serve the open viewer first.

**Acceptance** — Identical sharpness and colours at DPR 1/2/3. Drag quickly to the end, jump back, open a picture and demonstrate cache hits. Compare Wi-Fi, a throttled mobile profile and loopback with the same pictures. No new requests for areas passed over. Existing limits apply when data saving is enabled. Test PHOTO-3, FB-14, FB-16 and FB-18. Change the number of concurrent downloads only with A/B measurements.

## T06 Sort index and server-side jumps

**Task** — After the decision in T00, build an isolated service in `backend/app/services/`. Compare the existing two date branches with a narrow, updatable projection. For each account’s newest-first view, the exact count and an entry point near a position must be known. Compare monthly counts with extra boundaries for large months against fixed blocks. Avoid storing a permanent absolute rank per picture. T06 owns `models.py`, `schema_utils.py` and revision updates on writes.

**Acceptance** — The first, middle and last 100 matches agree with the reference. Test identical microseconds, missing date, all photos in one month, changed time zone, deletion and a second account. SQL plans show bounded work after a known anchor. Report build, write, repair, storage and import costs on SQLite and PostgreSQL. Test interruption and resumption during the build. Use the old read path until the build is complete. For pairs, demonstrate the agreed behaviour or explicit fallback.

## T07 Versioned window API

**Task** — Implement the read side of T00 on top of the service from T06. Provide dedicated routes and response types for the overview, windows and position lookup. Reuse the filter semantics in `backend/app/routers/hub.py`. Use the existing `library_json` only for requested IDs and measure its costs. Preserve the existing `/assets` and `/assets/compact` contracts. Do not advertise support via `/v1/features` yet.

**Acceptance** — Contract tests for first and last position, no matches, paging backwards, maximum window size, invalid combinations, stale revision and anchors belonging to other accounts. Never return mixed generations if data changes between position and detail queries. No pilot request may build all IDs of an account in memory. Provide API examples and error codes for T08 and T10.

## T08 Position-based grid with bounded memory

**Task** — In `frontend/src/features/hub/` develop a separate data model and adapter for `components/VirtualizedAssetGrid.tsx`. Keep using `useVisibleRange`. Separate `itemCount` from the tiles currently available. Include test data from T00. Share running requests per window, limit prefetching and cache size, and cancel obsolete requests. Put new network calls in `frontend/src/shared/api/`. Wait until T10 to switch `ImageHubBrowser.tsx`.

**Acceptance** — Test 200k logical entries, jumps to 90% and the end, keyboard navigation, returning from the viewer, pinch and rotation. Unknown positions retain their size and receive no incorrect ID. Set focus correctly once a requested tile loads. Fast dragging generates requests only for the destination area on release. Ten jumps back and forth remain within the agreed cache budget. Handle errors on either side independently, keep visible data on failure and prevent automatic retries on scroll.

## T09 Complete selection with a partially loaded grid

**Task** — In separate modules define a selection of explicit IDs, ranges or all matches minus exceptions. Bind it to account, query and revision. Implement bounded server-side resolution with an exact preview and a first end-to-end case for adding to a project. Check the collection again on execution. Document action limits, pairing rules and undo behaviour. Share only contract data with T07.

**Acceptance** — Test Ctrl+A, Shift across gaps, clearing selection, photos already linked, half a pair, a closed stack and a new import after confirmation. Preview again when the set changes. No silent partial actions. Never send 200k IDs in one request. For actions awaiting migration, explicitly use the previous complete flow or leave the view in its existing mode. No additional permission to delete or export. Include a dedicated test for expired context and account B.

## T10 Enable the server library and apply changes

**Task** — This is where T07 to T09 come together in `frontend/src/features/hub/ImageHubBrowser.tsx`, `libraryUpdates.ts`, `frontend/src/app/pages.ts`, `frontend/src/shared/api/early.ts` and `backend/app/features.py`. Limit the first pilot to the agreed subset. Separate running and stored requests by account, source, filters, order and revision. Continue using `/changes`. Apply changes to the visible range directly. When positions move, anchor again using the top visible ID.

**Acceptance** — A direct link loads the first photos once. Even with slow login, avoid an extra sequential call before the first page. Test 1, 400, 401 and more than 2,000 changes, a swap with an unchanged total, late responses, a hidden tab and returning from offline use. Import must avoid a continuous restart loop. After logout no data appears in the next account. The previous path works with the pilot disabled, an older server or an unsupported source. T15 checks this state before wider rollout.

## T11 Android with local and remote photos

**Task** — Behind `shared/api/send.ts`, offer the new read path in `frontend/src/shared/library/{answer,lists,library,photos}.ts`. Start with local standalone operation, then support mixed operation. Advance local and remote continuation keys only by the items actually consumed. Track ID changes, pending edits, scope, local revision and server revision separately. Explicitly keep the proven path for combinations that cannot be resolved exactly.

**Acceptance** — Shared test cases with real API and local responses. Test offline use, reconnection, older API, upload and assigned ID, duplicate file, time zone difference, deleted photo and an account switch during retrieval. With 20k local plus 180k remote photos, match the reference order. With windowed loading enabled, the first screen must avoid transferring all local rows. Report bridge calls, bytes, time, memory and tested devices.

## T12 Stars, search and other filters

**Can start now** — Measure the three parts of `list_hub_facets` individually. In the 200k run, this was the most expensive request at 1,988 ms of process CPU time. Compare camera, lens and `subjects.count_kinds` with and without recognition data. Check whether the queries really read only the intended indexes and columns. Try a targeted query change before a new cache. This part can be completed in a separate PR independently of T07 and T10.

**Integration after T10** — Evaluate profiles from T01 per filter. First address the most expensive common combination in `backend/app/routers/hub.py`, `services/photo_index.py`, `services/photo_suggestions.py` and `services/library_lists.py` under `backend/app/`. Measure count and first matches separately. Try a stored summary or search index only for demonstrated bottlenecks. Keep the existing flow for unsupported filters.

**Acceptance** — Automatically compare all matching IDs, order and count against the old path. Test four stars or more, manual decisions taking precedence over AI, several projects, partial words, one and two characters, umlauts, months, folders, renamed projects, no matches, combined filters and two accounts. Counts remain exact. SQLite without optional extensions and PostgreSQL without extra privileges must continue to work. Report additional import and storage costs.

## T13 Treat large individual projects separately

**Task** — Run `backend/tools/benchmark_project.py` with a correctly sized overall library. Examine `frontend/src/features/workspace/ProjectWorkspace.tsx`, `frontend/src/shared/api/assets.ts` and `backend/app/services/assets.py`. For large projects, deliver the ordered range with known edits. Protect the first 200 files and existing behaviour of small projects. Model project logic for stacks, edits and selection explicitly.

**Acceptance** — Test 5,000, 10,900 and 50,000 project files including pairs and manual stacks. Check the first view, changing order without another flood of detail requests, keyboard, date filters, selection, filmstrip and export of all photos. The display distinguishes files from visible photos. An edit in progress survives a late response. Extend `openLargeProject.test.tsx`. A project with 200k files is a separate load test.

## T14 Decouple Android backup from opening the library

**Task** — Take on the existing open item [phone-photos 10.2](../../../openspec/changes/phone-photos/tasks.md). In `mobile/android/app/src/main/kotlin/io/github/jome92/arciva/backup/`, profile calls from `PhoneMedia.kt`, `BackupRun.kt` and `BackupQueue.kt`. Check whether the incremental gallery comparison in `library/Library.kt` can be reused. Keep the TypeScript list contract unchanged. This work is independent of the window project.

**Acceptance** — On supported devices, avoid rereading all metadata when nothing has changed. Compare 50k photos with 0, 1 and 100 new files. Test changed permissions, removed memory card, MediaStore change, changed rule, interruption, deletion and Android without generation numbers. Reconcile again safely when uncertain. Measure foreground time to the grid during backup. Backup must never skip a file or restore removed photos.

## T15 Platform acceptance and rollback

**Task** — Run the [test matrix](measurements.md) for T10 and then for each enabled path. Record device, browser engine, server, database, network, dataset and revision in every result. Publish only aggregate figures. No personal pictures or logs with identifiers. Keep the old path available throughout the trial.

**Acceptance** — A release decision for each profile with before and after measurements, variability and known exceptions. Mark untested platforms as open. Practise rollback with a running import and offline changes. Leave the affected path disabled for mismatched results, data from another account, incomplete actions, image quality loss or sustained memory growth. Add the specific change to the user guide only after documented acceptance.
