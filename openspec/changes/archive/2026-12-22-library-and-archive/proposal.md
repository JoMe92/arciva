## Why

Arciva is organised by projects. The start page shows them as tiles, the archive holds finished projects, and the image library shows every photo across all projects. A walkthrough (phone 390×844, desktop 1440×900) shows that the last two do not work as intended:

- The library has no view of all photos. It opens one project, and the date view stays empty until year, month and day are chosen. Tapping a photo does nothing.
- Photos imported directly into the library belong to no project and never appear in it.
- The archive is stored in the browser. A project archived on the phone is still active on the desktop. The archive has no address, so the back button leaves the app, and an empty archive says "No projects yet — create one".
- Changes made in the project settings on the start page (name, client, description, tags) are lost after a reload.

## What Changes

- The library opens with all photos, newest first. Projects and dates narrow it down.
- A tapped photo opens large, with a way to the projects that contain it.
- Photos without a project are part of the library.
- The type filter works, and the count shows all matching photos.
- The archive state and project tags are stored on the server. Projects archived in a browser so far are carried over.
- The archive gets its own address `/archive`.
- Project settings on the start page are saved.
- "Image Hub" is called "Library" everywhere.

## Capabilities

### New Capabilities
- `photo-library`: finding and viewing photos across all projects.
- `project-archive`: archiving projects and keeping their details.

### Modified Capabilities

None.

## Impact

- Database: `projects` gets `archived_at` and `tags`. Both are added on startup.
- API: project responses and updates contain `archived` and `tags`. Library pages contain `total`.
- Frontend: start page, library page, import dialog.
