## Why

In a walkthrough of a project with 5,000 photos at 390×844, 844×390 and 1440×900:

- There is no search, and photos cannot be filtered by camera or lens, unlike in the library.
- Photos are in the order of their import, and nothing can change that. On a phone, reaching a certain month takes hundreds of swipes, while the library has a handle for it.
- The filters do not say how many photos match, and in landscape their end is cut off.
- When the list changes, for example by a filter, the open photo is replaced by another one that now has its position.

## What Changes

- Search, camera and lens in the filters of a project, with the same rules as in the library.
- An order of photos: newest first, oldest first, last added first, or by name. Newest first is the default, as in the library. The browser remembers the choice.
- The handle with the month in the grid of a project, if it is sorted by date.
- The filters name the number of photos and lead to them. In landscape they use two columns.
- The open photo stays open when the list changes.

## Capabilities

### New Capabilities
- `project-photo-list`: order, search and filters of the photos of a project.

### Modified Capabilities

None.

## Impact

`GET /v1/image-hub/matches` returns the ids of matching photos. `GET /v1/image-hub/facets` accepts `project_id`, `GET /v1/projects/{id}/assets` accepts `sort`.
