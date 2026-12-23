## Why

Somebody who comes from Lightroom, Capture One or another app has thousands of photos with ratings, keywords, albums and edits. Arciva took only the files, so all this work was lost and switching was hardly worth it.

## What Changes

- A page asks which app the user comes from and shows the steps for it. New accounts see it once and can skip it. Afterwards it is offered on the empty start page, in the empty library and in the settings.
- Catalogs of Lightroom Classic and Capture One are read. Before anything is imported, the user sees what is in them and what stays behind.
- For all other apps, XMP files, metadata in the photos and the JSON files of Google Photos are read.
- Albums and folders become projects. Ratings, labels, flags, keywords and captions come along.
- Edits of Lightroom and Capture One are translated into adjustments of Arciva, as close as possible.
- An interrupted move can be continued, and nothing the user did in Arciva is replaced.
- Every import into a project uses a rating that is stored in the photo.

## Impact

- New capability: photo-move
- New tables: moves, move_photos, arriving_records. New columns: assets.keywords, projects.moved_from
- Affected code: import, worker, merging of duplicates, search, settings, start page

## Limits

- The makers do not document their catalogs. Tables and columns that a version lacks are left out. The tests use catalogs made for them, not catalogs of the apps.
- The strength of translated edits is estimated, not measured against the other apps.
- Masks, retouching and corrected perspective stay behind.
- The user has to export photos from Lightroom's cloud, because Adobe offers no way to download the originals for other apps.
