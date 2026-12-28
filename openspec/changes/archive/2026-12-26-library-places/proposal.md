## Why

The library had eight pages, and three of them did not work for its users:

- **Similar photos** said "Comparing your photos…" and nothing else. The comparison ran inside the request of the page, for all photos of the account, and its result was only kept in the memory of one process. Nobody saw whether anything happened, a second visit started it again, and after a restart it began at zero.
- **Collages** listed the drafts of all projects in the library. But a collage is made of the photos of a project, and is needed while working there. The project itself did not show its drafts, and the editor led back to the library.
- **Color profiles** describe cameras and films, not photos. A calibration could only be started from an open photo in a project, although the page explains what a calibration is.

## What Changes

**Similar photos**
- A worker compares the photos in the background, each photo once. The description of a photo and its group are stored.
- New photos are only compared with what is known. Nothing starts again when the page is opened.
- The page says how many photos are compared, with a bar, and shows the groups found so far.

**Collages, books and films**
- A project lists its drafts beside its photos, and starts a new one there, with the selected photos or an empty page.
- The menu of a photo offers "New collage, book or film…".
- A draft leads back to its project.
- The list of all drafts is a page below the projects, and says to which project each draft belongs. The library has no page for them.
- One image of several photos for social media is no longer called a collage.

**Color profiles**
- A place of its own in the navigation, beside projects, library and archive.
- Calibrations are sorted by camera.
- "Calibrate a camera…" starts on the page, with a photo of the library, and saves the calibration without changing a photo.

## Impact

- New capability: drafts. Changed: photo-library, adaptive-layout, color-charts, photo-export
- New table `photo_looks`. `GET /v1/image-hub/similar` also answers with `photos` and `compared`. `GET /v1/creations` takes `project_id` and answers with `project_title`
- Native module: `similar_pairs` replaces `similar_photos`
- Affected code: worker, navigation, project workspace, pages "Similar photos", "Collages, books and films" and "Color profiles", user guide, design system
