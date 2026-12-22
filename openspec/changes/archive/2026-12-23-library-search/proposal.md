## Why

In a walkthrough of the library with 5,000 photos, the search found nothing for "fujifilm", "x-t5", "may 2024" and "test dscf0311", although there are photos for each. It only compares the whole text with file and project names. Camera and lens can neither be searched nor filtered.

## What Changes

- The search also covers camera, lens, keywords, title and description from the file, project tags, and dates such as "2024" or "may 2024".
- Several words narrow the result down; each may match something else.
- The filters offer the cameras and lenses that occur in the library.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-library`: search and filters.

## Impact

New columns `camera`, `lens` and `search_terms` in `assets`, filled from the stored metadata. They are added when a new version starts, and the worker fills them for photos already imported. New endpoint `GET /v1/image-hub/facets`.
