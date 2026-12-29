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
that changes membership or a sorting key. A rating or edit leaves it alone.

Build a directory on the first jump. Keep the date and ID for every 512th photo,
using the same order as the first page. The API process retains at most 16 directories.
A request can start at a position or find a photo by ID. Check the revision again
after reading. A mismatch tells the client to refresh and recover its position by ID.

The browser keeps the first page and normally eight windows of 128 photos. Visible
and selected photos can keep extra windows alive. A jump cancels the last destination.
If a selection crosses a gap, resolve and check the full order before acting on it.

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
