# Finding a client's rating and marked place

The [six-photo example](konzept.md#sechs-fotos-als-probe) is the acceptance fixture. The implementation covers **Shared galleries**, the project workspace and the server-backed library. The [versioning decision](../../../docs/architecture/adrs/ADR-0023-gallery-feedback.md) distinguishes photo versions, the host cursor and the owner’s feedback revision. The following baseline describes the application before implementation.

## Starting point

Checked against `develop` at `9b7ddb3e5`. These details matter where the earlier [gallery proposal](../client-galleries/design.md) describes work still to come.

| Current path | What it provides and what to change |
| --- | --- |
| [Sharing presets](../../../frontend/src/features/galleries/ShareGalleryDialog.tsx) and [visitor rules](../../../backend/share/rules.py) | The selection preset enables comments. Stars are opt-in. Accept 1–5, with 0 for clearing. Keep these permissions. |
| [Local visits and project summaries](../../../backend/app/services/gallery_visits.py) and [host synchronization](../../../backend/app/services/gallery_host.py) | Local tables and the last validated hosted snapshot already contain individual marks and comments. The owner sees earlier local visits alongside hosted ones. Today only visitor comments and sent selections set the news flag. |
| [Owner responses](../../../backend/app/schemas.py) and [routes](../../../backend/app/routers/galleries.py) | `GalleryPhotoFeedback` omits star-only feedback. Its `galleries` means galleries with visitor comments. Detail stars are name/value pairs and comments lack a visitor key. A name cannot join them. |
| [Workspace](../../../frontend/src/features/workspace/ProjectWorkspace.tsx), [client filters](../../../frontend/src/features/workspace/clientFeedback.ts) and [suggestions](../../../frontend/src/features/ai/suggestions.tsx) | One client filter at a time. Pairing precedes filtering. The ordinary minimum uses `shownStars` and may include a pending suggestion. |
| [Gallery page](../../../frontend/src/pages/GalleryPage.tsx) and [inspector](../../../frontend/src/features/workspace/components/ClientRequests.tsx) | A tile shows the highest visitor rating. The inspector fetches comment galleries on demand, maps shapes and routes answers. A rating alone needs its own entry to the inspector. |

## How a match is decided

1. Check account, visible gallery membership, current asset and, when requested, project membership. Use the owner's mapping from gallery number to asset. A hidden or removed copy cannot contribute. Earlier links retain their source label.
2. Use the saved rating on the asset's project link for **My rating**. A stored rating, including an accepted suggestion, counts. A pending suggestion does not. Keep the existing minimum with suggestions as the default. Choose either the usual minimum or an exact personal rating in the same control. Never silently combine the two modes.
3. Group visitor facts by **gallery ID, stable photo number and visitor key**. The visitor key includes origin and ID. Treat names as self-reported. Separate visits made under one name may belong to one person. The current owner service uses negative local and positive hosted IDs. Validate the source before combining. A display name, device or matching name in another gallery never establishes identity.
4. Test client stars and selection in this group. A visitor with only a comment still has a group. Match all requested comment attributes on **one** visitor comment in the group. Exclude owner replies, whole-gallery comments and selection messages. A photo qualifies if any group passes. Several qualifying groups count as one photo.
5. Apply the whole comparison to each file before reducing a RAW/JPEG pair to a tile. Either member can qualify. Keep the matching file as the target and name its type when it differs from the cover. Never join a RAW rating to a JPEG comment. Apply the usual stack placement afterwards and reveal the matched member on entry.

The comparison uses this predicate within the owner’s eligible assets.

```text
personalOK(file) AND EXISTS group for file WHERE
    inScope(group.gallery, group.visitor)
    AND (noRatingTest OR starsMatch(group.stars))
    AND (selectionNotRequired OR group.chosen)
    AND (noCommentTest OR EXISTS comment in group WHERE
        (anyState OR comment.done = requestedDone)
        AND (markNotRequired OR comment.shape is present))
```

With no client conditions, skip the existence test entirely. A gallery or visitor alone scopes the view to their photos with a rating, selection or visitor comment. **All photos** in the gallery continues to show every shared photo. **Rated by a client** means any nonzero value. An exact rating replaces that choice. A shape still counts when a later crop hides it. Stars are current for the numbered photo. New ratings and photo comments record the copy version. Leave historical rating versions unknown.

## Working through the results

- Keep **Kundenfeedback** discoverable in project filters, even while the first response is pending. On a project with galleries, a header action opens its relevant galleries, with a count of galleries with news. Reuse the gallery page for the review. The same gallery may be relevant to several projects through shared assets. A gallery-level notice does not claim that a particular photo changed.
- From the gallery, **Im Projekt anzeigen** carries the gallery, optional visitor and active criteria. Prefer the originating project if it still contains the target. Otherwise offer the owner's matching projects. Without one, review the photo in the gallery, show its comments and offer the existing add-to-project path. Only enable the personal comparison with a project. No automatic creation, picking or copying.
- Use the existing photo navigation state plus gallery, visitor and optional comment keys. Resolve the file after loading, expand its stack and restore the prior filters and scroll anchor on return. If other filters hide the target, explain and offer to clear them. If gone, show the remaining results. Never substitute a different photo silently.
- Extend [FiltersDialog](../../../frontend/src/features/workspace/components/TopBar.tsx) and [active filters](../../../frontend/src/features/workspace/activeFilters.ts). Keep a labelled choice for each value and pressed chips for independent tests. Use one status choice for any, open or completed comments. Changing galleries clears an incompatible person and announces that change. Show the result count, each removable condition and clear all. A short screen keeps the header reset. Follow FORM-7, FORM-10, FORM-20 and KEY-12 in the [design rules](../../../docs/design-system/rules.md).
- Preserve the editable personal stars and AI indication. A read-only client summary identifies the matching rating, or the number of ratings when no single value represents them. Count open requests separately. Label the scope of counts. In a filtered view show matching requests first and offer all feedback. On small tiles shorten the text and retain the complete accessible name. Keep the whole tile one target (PHOTO-6, AI-2, INPUT-2).
- Keep separate sections per gallery, with individual ratings and the matching comments first. Reuse numbered overlays, the eye, the outside-crop and unknown-framing hints. An answer goes to the current gallery audience. Keep the earlier-link warning. Resolving a comment removes the photo from open results only after its last matching request is closed. Hold the editor and any unsaved edits steady until the user moves on. Restore focus, offer reopen and continue through the remaining matches (NAV-8, SAVE-5).

## Owner API and cost

**First step.** Reuse `feedback_of` and the visibility rules in [galleries.py](../../../backend/app/services/galleries.py). In a service, index marks and comments once per relevant gallery. Accumulate per visitor and photo number before reducing to asset summaries. A scan per photo per visitor would multiply the cost. The host validator allows up to 200,000 marks and 10,000 comments per snapshot. Return compact matches and fetch detail only for the open photo.

Keep `GET /v1/galleries/project/{project_id}` compatible. Offer a capability-gated variant of the owner query with typed filters. The following is a proposed contract.

| Part | Values |
| --- | --- |
| Scope | Authorized project or gallery, optional gallery within the project, optional visitor within that gallery |
| Customer conditions | `stars` omitted, `rated` or integer 1–5, `chosen`, `comment` omitted, `any`, `open` or `done`, and `marked` |
| Result | Per matching asset, rating count, matching star values and count, open and marked comment counts, and a representative matching gallery, photo number and visitor key. Include distinct gallery summaries and the last known sync status separately. |
| Detail | On demand, return owner-only visitor keys on marks and comments, grouped by gallery and numbered photo. Keep existing name/value tuples for older clients. Return names, text and shapes here or in the scoped person picker only. |

Use the same matching function for gallery review and project summaries. Intersect returned asset IDs with the current project ratings **before** [pairing](../../../frontend/src/features/workspace/photoChanges.ts), so a local rating change updates the view immediately. Keep comment gallery IDs separate from rating evidence. A star-only photo must never pass **With comments**. Keep the unfiltered summary for general counts. Include scope and filters in request keys, ignore obsolete replies and share in-flight requests. Put calls in [the API layer](../../../frontend/src/shared/api/galleries.ts). Older servers keep existing filters and explain unavailable comparisons.

**Second step.** The library must apply the predicate before counts, ordering and pagination. Avoid downloading an account's feedback or intersecting one loaded page in the browser. The [hub](../../../backend/app/routers/hub.py) already supports a user-only minimum. Exact values require equality on a specific project link. The [library](../../../backend/app/services/library.py) otherwise prefers a recent project when displaying a rating.

For large libraries, use a rebuildable owner-only index with one row per account, asset, gallery, number, visitor origin and ID. Include current stars, chosen and counts of open, done, open marked and done marked comments. Use indexed existence queries, preserving one result per asset. Keep text and names out of this index. Update affected rows on local writes, replace hosted rows with each accepted snapshot, and reconcile membership on moves, removal, trash, restore and deletion. Rebuild existing galleries in batches, report incomplete coverage and verify against the first-step matcher on SQLite and PostgreSQL. Recheck ownership and visibility on reads. Benchmark before committing to this extra storage.

Round-trip conditions through the [hub serializer](../../../frontend/src/shared/api/hub.ts), active chips, search, smart albums and return state. Save scoped IDs only. A missing scope must offer repair and never expand an album to everybody. Keep these functions in the server-backed library. A phone using local photos alone has no gallery account context.

## Arrival, failure and privacy

- Keep one news flag per gallery. Add a new or changed positive visitor rating to the existing triggers. Compare actual previous values on local writes and validated snapshots on the host. A repeated value, clearing stars, a view, a draft pick or the owner's reply alone raises no new notice. A reset still removes the value from results. Several changes before one host sync may collapse to one current state.
- Use the existing [navigation](../../../frontend/src/components/AppNav.tsx) badge with feedback wording and a project entry. Reading a filtered summary leaves news intact. Acknowledge only after the owner has seen the gallery feedback overview. Today `GET /{gallery_id}/selection` clears the flag even though the [selection dialog](../../../frontend/src/features/galleries/GallerySelectionDialog.tsx) omits ratings. Make that read side-effect free. The selection dialog stays focused on picks and leaves the notice intact. Only the full overview acknowledges feedback after rendering. Guard acknowledgement against newer feedback arriving between render and confirmation, for example with an owner-side revision checked on write. Only the explicit done action closes a request. Count affected galleries once, even when several photos changed (FB-10).
- Today the [navigation query](../../../frontend/src/features/galleries/useNewSelections.ts) polls every five minutes and project feedback every minute. A connected gallery host is normally checked about every 30 minutes. [Opening the gallery](../../../frontend/src/pages/GalleryPage.tsx) requests fresh data and checks again about every five seconds, with a ten-second minimum between requested host fetches. Reuse this on entry to active review. Keep normal browsing cheap. Show the last successful host check separately from a local page refresh. Never promise immediate delivery while the home server is off.
- Invalidate affected views after a sync or [gallery action](../../../frontend/src/features/galleries/useGalleryWork.tsx). Keep prior results and drafts on failure. Mark stale data, offer retry and distinguish no connection, loading and zero matches. Avoid applying a bulk action to a partial result (FB-12, FB-18, SEL-9).
- Check account access on every scope, including the project, gallery, visitor, photo and comment. Validate hosted references and ranges, keeping the previous snapshot on failure. Expose no cross-account counts or identifiers. Clear cached data on logout. Limit visitor names to their gallery. Keep feedback out of personal metadata, original files, exports, public APIs of other galleries and AI requests. Existing visitors retain their current view and permissions.
