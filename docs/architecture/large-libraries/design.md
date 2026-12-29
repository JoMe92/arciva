# Proposed redesign

[Decision brief](README.md) · [Tasks](threads.md) · [Measurement plan](measurements.md)

This design describes possible follow-up work. The endpoints, field names and limits are proposals. The current client knows the entire sorted list, so it can jump and select without further coordination. The new model must offer the same capabilities with a partially loaded list.

## 1. A fast start and an exact position

A **window** contains a contiguous range of visible tiles for a query. An **anchor** identifies the sort key near a known position. Together they support sequential paging and jumping straight to the end. Paging needs only the neighbouring entries. Jumping also requires the distribution of matches.

```mermaid
flowchart TD
    Open["Open the library"] --> First["Existing first page with 100 entries"]
    First --> Visible["Prioritise the first visible pictures"]
    First --> Ready{"Window support ready for this view?"}
    Ready -->|No| Old["Existing compact list and details"]
    Ready -->|Yes| Index["Positions, count, time span and revision"]
    Index --> Range["Grid requests only visible positions and a few ahead"]
    Range --> Origin{"Data source"}
    Origin -->|Server| Page["API reads from the relevant key"]
    Origin -->|Android| Merge["Merge local and remote windows"]
    Page --> Cache["Bounded cache per account and view"]
    Merge --> Cache
    Cache --> Range
    Updates["Changes while viewing"] --> Cache
```

**Pilot.** `mode=all`, newest first, no additional filters, server library, no pair grouping and no project selection dialog. Start with collections above 5,100 files. This corresponds to the current switch after the page of 100. Check the threshold later with real data. Enable each further combination separately. An enabled view has exactly one source for loading more. The existing automatic `fetchOlder` must then skip the additional compact list.

**First page.** Preserve the early request in parallel with login and page code. For eligible views, the server can include optional extra information in the first response. This includes the revision, the exact number of visible tiles and the next key. Older clients can ignore these fields. If the capability is still unknown, draw the first page and use the server capability already being checked in parallel. Avoid a blocking extra round trip. In native apps, treat a saved first response as provisional until the fresh one arrives.

**Precedent and limit.** Immich separates [time buckets from the contents of a bucket](https://github.com/immich-app/immich/blob/main/server/src/controllers/timeline.controller.ts). The separation is useful for Arciva. A single month can contain a wedding, a large scan import or the entire library. Requests within a bucket therefore need a fixed upper bound too.

## 2. Contract for parallel development

| Component | Proposal for T00 | Guarantee |
| --- | --- | --- |
| Capability | `library-windows-v1` via [features.py](../../../backend/app/features.py), plus eligibility of the specific view | Use the current path without support. Preserve the meaning of `cursor`. |
| Overview | Optional in the first page or `GET /v1/image-hub/overview` | Query key, revision, `file_total`, `tile_total`, scale, time buckets and their visible counts. No list of IDs. |
| Window | `GET /v1/image-hub/window` with query, revision, one of `after`, `before`, `at` or `around_id` and `limit` | `at` is zero-based. The result contains the starting position, ordered tiles, previous and next keys and revision. Set a hard limit, for example 256. |
| Selection | `POST /v1/image-hub/selection` | Check scope and exceptions, return the number of photos and affected files. The context is short-lived and bound to the account. |
| Changes | Existing `/v1/image-hub/changes` with compatible information about affected ranges | Never insert positions from a new revision into the old one. |

Example of a jump to 90% of a library without grouping. The response is shortened to two tiles and the IDs are symbolic.

```http
GET /v1/image-hub/window?mode=all&sort=newest&revision=r17&at=180000&limit=2
```

```json
{
  "revision": "r17",
  "start": 180000,
  "tile_total": 200000,
  "file_total": 200000,
  "before": "prev",
  "after": "next",
  "tiles": [
    { "key": "a", "primary": "a", "members": ["a"] },
    { "key": "b", "primary": "b", "members": ["b"] }
  ]
}
```

The production response must include the display data this range needs or resolve it in batches. For a visible window, compare a ready-to-use grid record containing versioned URLs, dimensions, type, rotation and necessary marks with a package of keys followed by a detail request. Choose the option that displays pictures sooner. Small records suffice for prefetching. Keep EXIF blocks, originals and complete edit histories out of new lists.

**Errors and scope.** The server takes the account from the login and checks permission and ownership again on every request. Continuation tokens are opaque and bound to query, order, account and revision. Return 422 for invalid combinations, the same 404 for unknown or inaccessible photos and 409 for a valid but outdated view with a request to reposition. On 409, keep the top visible ID and pixel offset, reload using `around_id` and choose the nearest valid neighbour if the anchor was deleted. During sustained imports, limit retries and batch changes. On connection errors, keep loaded data visible and offer a retry.

## 3. Database and ordering

1. **Use existing indexes first.** [newest_page](../../../backend/app/services/library_lists.py) already reads photos with and without capture dates separately. [ADR-0014](../adrs/ADR-0014-lean-photo-list.md) explains why extra indexes for projects can slow down other queries. Examine the query plan and compare read and write costs before changing the schema.
2. **Define sort keys precisely.** For “Newest”, sort by date according to [PHOTO_DATE](../../../backend/app/services/photo_index.py) descending and ID ascending. After `(t, id)` use `date < t OR (date = t AND id > id_last)`. Preserve full database time precision in the continuation. Milliseconds from the compact list alone are insufficient when timestamps coincide. To page backwards, reverse comparison and sort order, then restore reading order before returning the result. A simple tuple comparison with `<` across both fields would be wrong with mixed directions.
3. **Check the cost of locating positions first.** For infrequent jumps, compare a narrow indexed offset query with prepared anchors. Fetch the normal look-ahead from the last key. [SQLite explains the cost of deep offsets](https://sqlite.org/rowvalue.html#scrolling_window_queries), as does [PostgreSQL](https://www.postgresql.org/docs/current/queries-limit.html). A suitable [B-tree for the sort order](https://www.postgresql.org/docs/current/indexes-ordering.html) can avoid a separate sort before `LIMIT`. A logically correct comparison alone does not guarantee a fast execution plan.
4. **Add a narrow read table if needed.** It could contain account, visible key, precise sort time, primary ID, type and pair reference, ordered by `(user_id, sort_time DESC, tile_key ASC)`. First establish how the ID of the first sorted pair member determines the current rank. The JPEG shown on top may differ from the first member in sort order. Use the server clock for imports without a capture date. If the server time zone changes, rebuild the projection or use the existing calculation. Check SQLite plans with [EXPLAIN QUERY PLAN](https://sqlite.org/eqp.html).
5. **Support exact jumps without renumbering.** For example, store the visible tile count for each month and divide it into blocks targeting 512 entries. At 200k, evenly filled blocks would give around 391 boundaries before extra month boundaries. Prefix sums of the counts identify the block containing the target position. From its first key, skip only the small remaining distance. Split growing blocks and merge blocks after deletions. For identical timestamps carry the ID as part of the boundary. Avoid shifting a global rank column when a new photo arrives at position zero.
6. **Require consistency before release.** Update counters, block boundaries and sort changes in the same transaction or mark the projection as stale for the affected query. Read data and version from a consistent view. Check the revision before and after multi-part queries if the database provides no shared snapshot. Keep transactions closed while waiting for user input. Ratings that leave the position unchanged update only the affected tiles. With a rating filter, the same change may alter the result set.
7. **Protect migration.** Build in small resumable batches, record progress and catch up on concurrent changes. Include new indexes and their statistics on existing installations. Compare counts, samples of the order and account isolation before switching. Use old queries until the build is complete. Treat rebuildable data separately from originals and the authoritative metadata database.

## 4. Client, pictures and mobile use

**Bound the work.** Give the existing [grid](../../../frontend/src/features/hub/components/VirtualizedAssetGrid.tsx) a logical tile count and access to a range. Reserve space for unknown items. [useVisibleRange](../../../frontend/src/shared/hooks/useVisibleRange.ts) determines the target. Start the experiment with 128 tiles per subsequent window and at most eight retained windows per active view. A second global limit keeps inactive filters from each holding their own cache. Larger screens may use several bounded windows. Restore position after a pinch, switching to list view or returning from the viewer using ID and relative offset. Engines may limit scrollable height. Check the last row at 200k and 300k on real devices, dividing the scroll area into virtual sections if necessary.

**Cancellation and priority.** Share one running request per key. On new navigation, cancel obsolete requests via `AbortSignal` and also exclude late results by generation. Update only the section name while dragging, then load the destination on release. Give the open photo priority over visible tiles and visible tiles priority over prefetching. The [image queue](../../../frontend/src/shared/imageQueue.ts) already distinguishes HTTP/1.1 from other cases. The existing limits of 8 and 24 are starting points. Measure the best concurrency. [GridPicture](../../../frontend/src/shared/components/GridPicture.tsx) remembers seen URLs in a set. Check its size and hit rate after long sessions. If needed, cap it and clear it when switching accounts. Whether a URL has been shown and whether it is in the HTTP cache are separate facts.

**Image quality.** Preserve sizes 256, 512 and 1024, the 2048 preview, [private versioned URLs and ETags](../../../backend/app/routers/assets.py). Load only the required variant and keep smaller pictures visible until the sharp version is ready. Assuming four bytes per pixel, 24 decoded square pictures with sides of 512 pixels need 24 MiB. At 1,024 pixels they need 96 MiB. Actual aspect ratios, decoders and GPU copies change the footprint. A URL cache cannot reliably bound memory for decoded images.

**Android.** Retain [ADR-0018](../adrs/ADR-0018-local-library.md). The local SQLite file keeps changes durably and the WebView receives small ordered ranges. Maintain a separate continuation and revision for each source. Merge the two sorted ranges up to the desired size. Consume remaining items only in the next window. Distinguish an unconfirmed server ID, a renamed local ID and a true duplicate. A jump requires common boundaries in both collections. Otherwise, keep the old path for now. [Android’s paging documentation](https://developer.android.com/topic/libraries/architecture/paging/v3-network-db) shows how local data and remote continuation keys work together. Arciva can use the existing TypeScript model for this.

**Backup and iPhone.** The native Android library already supports incremental reconciliation. For the backup queue, check separately whether the [MediaStore generation](https://developer.android.com/reference/android/provider/MediaStore#getGeneration(android.content.Context,%20java.lang.String)) per volume is usable with the matching version. When permissions or available media change, never infer deletions from incomplete data. On iPhones, optimise Safari and the PWA first. For future native access, Apple describes [PHCachingImageManager](https://developer.apple.com/documentation/photos/phcachingimagemanager) for selectively preloading nearby local images.

**Desktop and server.** On Windows, compare WebView2 and browser costs on the same backend. On Linux, measure the Qt window and browser separately. Keep the database and frequently used previews on local SSD storage. [Arciva supports external storage for originals](../../network-storage.md). [SQLite WAL requires the same host](https://sqlite.org/wal.html). Measure imports, development, AI and backup under load. [Helpers as described in ADR-0013](../adrs/ADR-0013-one-server-with-helpers.md) can take on image processing. The number of IDs read and the JavaScript work in the grid remain the same.

## 5. Changes, filters and actions

**Changes.** The [client](../../../frontend/src/features/hub/libraryUpdates.ts) invalidates lists when more than 400 IDs change. The [server](../../../backend/app/services/library.py) limits changes to 2,000 and overlaps the interval by ten seconds. [Polling](../../../frontend/src/shared/hooks/useChanges.ts) already depends on activity and visibility. The same signals suffice for the pilot. At 401 changes or very large numbers of changes, refresh only the overview and currently needed windows. A deduplicated event for a photo outside the visible area triggers no detail request. Tracking only the total would miss a simultaneous import and deletion that leave the count unchanged.

**Filters and search.** For general sort orders, [sorted_page](../../../backend/app/services/library_lists.py) gets the match count with `count(*) over()`. Even a small first page can therefore depend on all matches. Before adding a search component, measure SQL time for counts, joins, sorting, search words and output. For a few recurring filters, consider versioned summaries per account. Avoid a full matrix of arbitrary filter combinations. Rare queries can initially use the current path. If an exact count arrives later, make provisional status clear. “Select all” waits for a complete, valid set.

For text search, preserve the normalisation and matching rules in [photo_index.py](../../../backend/app/services/photo_index.py) and the links to projects, folders and people. For measured substring search problems, candidates include [SQLite FTS5 with trigrams](https://www.sqlite.org/fts5.html#the_trigram_tokenizer) and [PostgreSQL pg_trgm](https://www.postgresql.org/docs/current/pgtrgm.html). SQLite’s pure trigram full-text search finds no substrings shorter than three Unicode characters. Short terms and incompatible search rules still need the existing check. Adopt candidates only after verifying identical result sets and measuring index size and import time. Semantic AI ranking follows a separate path.

**Selection.** A loaded window never implicitly defines the entire action. Track individual photos by ID, Shift ranges by two anchors from the same revision and “All” by a filter context with exceptions. The server resolves a selection within permissions, reports the number of photos and affected files and checks the revision again before execution. Freeze the target set before an action that changes its own filter. Advancing an offset through a shrinking set would skip entries. Multi-part actions require idempotent resumption, known progress and the promised undo behaviour. [Existing API limits](../../../backend/app/schemas.py) vary by action. Fall back to the full mode for now if the new mode cannot reliably support an action.

**Projects and pairs.** The library lists a photo in several projects once. Projects distinguish manual stacks from RAW/JPEG pairs. In a closed manual stack the action affects only the top photo. In a RAW/JPEG pair it affects the associated files according to the action. A project dialog may add only a missing half. The data model therefore needs separate fields for tile ID, primary file and affected members. Moving or editing an entry must keep the same photo open in the viewer. Keyboard controls, date filters, the filmstrip and complete exports are part of the transition.

## 6. Decision after the first experiment

| Option | Benefit | Cost and decision criterion |
| --- | --- | --- |
| Existing compact list with small corrections | Low risk, full selection and jumps stay simple | Data volume remains proportional to collection size. Keep if real devices meet measurement targets and memory limits. |
| Process the compact list in binary form or in a Web Worker | Less Base64 work or less work on the main thread | All IDs are still required. At 199,900 simple entries, 25 raw bytes each already take nearly 5 MB. Prioritise only if decoding is a demonstrated bottleneck. |
| Bounded windows with an overview of positions | Data volume on opening depends mainly on the visible area. Suits slow networks and smaller devices. | Extra work for exact ranks, revisions, offline data, selection and pairs. Recommended pilot if targets are missed. |
| Full local copy of the server library on each device | Potentially very fast local navigation after successful synchronisation | Initial sync, storage, deletions and switching accounts remain costly. Useful for existing local phone photos. Defer as a general requirement. |
| Replace the database, UI framework or server architecture | May address other load profiles | By itself this leaves the full transfer and object count unchanged. Consider only after demonstrating a separate bottleneck. |

**Rollback.** Keep the existing responses and the old client path available throughout the trial. On errors, disable the pilot for the affected view, discard its windows on the client and switch to the traditional query. Older clients remain compatible. Keep previously announced features in the list as required by `features.py`. Control current view eligibility and client rollout separately. Leave originals, edits, the local queue and account assignments unchanged.
