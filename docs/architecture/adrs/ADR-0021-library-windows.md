# ADR-0021. Jump to positions in large photo libraries

**Status** Proposed

## Context

The first page of a library can appear quickly while the browser is still downloading
and unpacking the IDs and dates for every other photo. A jump to the end of the grid
then waits for work proportional to the number of files. Imports can also change the
position of a photo before the next request.

## Decision

Keep the first page and its cursor. For an unfiltered server library with at least
5,101 photos, newest first and one tile per file, the server can also return an
opaque revision. It depends on the account, its current order and the time zone.
SQLite and PostgreSQL triggers change the account's revision in the transaction
that changes membership or a sorting key. Writing the same effective date, rating
a photo and editing one leave it alone.

Rank the suggested picks once per account in each process, retaining thresholds
for at most 128 accounts. Use both the order revision and an independent revision
for AI scores, so a new rating does not move photos in the grid. Check the
revisions again before caching a threshold. A change to a capture date can cause
one extra calculation, but imports need no second write for an unscored photo.
Backups omit both revision tables. Restore and upgrade create new tokens.

Build a directory on the first jump. Keep the date and ID for every 512th photo,
using the same order as the first page. The API process retains at most 16 directories.
A request can start at a position or find a photo by ID. For an ID, look up its
date, binary search the anchors by descending date and ascending ID, then find
the ID among up to 512 returned keys. Check the revision again
after reading. A mismatch tells the client to refresh and recover its position by ID.

The browser keeps the first page and normally eight windows of 128 photos. Visible
and selected photos can keep extra windows alive. A jump cancels the last destination.
If a selection crosses a gap, resolve up to 256 photos in one window or use the
full compact order for a longer range. Check all overlapping IDs and the revision
before applying any part of the selection.

## Alternatives

- A compact list uses one extra request and supports arbitrary filters and paired
  photos. Its transfer and client memory cost grow with the number of results.
- Counting past all earlier photos on each jump avoids a directory. Late positions
  then require repeated scans.
- Maintaining a position for each photo in the database makes an import at the
  beginning expensive.

## Consequences

The first jump after an order change ranks the matching rows once in the database.
Other API processes may build their own directory. Older clients can still follow
the cursor. Filters, other orders, paired tiles, native phone libraries and project
selection continue to use the existing list. See the [API](../../backend/api.md).
