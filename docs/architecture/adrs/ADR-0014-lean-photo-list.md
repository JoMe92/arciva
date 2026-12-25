# ADR-0014: The List of a Project Is Read from Indexes

**Status:** Accepted

## Context

A project with 10,900 files took between 3 and 80 seconds to open on a computer with a hard disk. The metadata of a photo has about 9 KB and lies between the few columns that the list shows, so SQLite had to read about 29,000 pages of 4 KB from all over the disk. The first 200 photos, which are shown before the rest, took as many: they are sorted by a date that was calculated for each photo of the project first.

## Decision

- An index of `assets` has all columns of the list, and one of `project_assets` has all columns of the link. SQLite is told to use them with `INDEXED BY`, because without statistics it does not.
- Both are read in the order of the photo ids, so a hard disk moves mostly forward.
- `project_assets.photo_date` stores the capture date, or the import date without one. An index with it returns the newest photos without reading the others.
- Triggers in the database keep that date up to date. The date of a photo changes in many places, also in statements for many photos at once, and one that is forgotten would be a photo in the wrong place.

## Alternatives

- **A table of its own for the metadata:** needs changes in every query that uses metadata, and moves hundreds of megabytes in existing libraries. The index alone reads over 80 % fewer pages.
- **Statistics instead of `INDEXED BY`:** the worker only gathers them again when a library has grown by half, so existing libraries would stay slow.
- **Dates set by the application:** see above.
- **Loading photos by period while scrolling:** needs less data, but filters, selection and keyboard work on the complete list today.

## Consequences

- The two indexes need about 15 MB for 54,000 photos, and every import writes them.
- SQLite also considers these indexes for other queries, and takes the wrong one where several look equally good. The covers of projects, the photos in the trash and the hub with one project therefore have small indexes of their own.
- An index that is added to a library with statistics gets its own at once. SQLite believes otherwise that it finds ten photos, and read four times as much for the hub.
- A new column of the list has to be added to the index as well, or SQLite reads the table again.
- PostgreSQL stores large values apart from the rows, so it only has the index for the date.
- Photos without a capture date are sorted by the clock of the server at the time of the import. If its time zone changes, those already there keep their date.
