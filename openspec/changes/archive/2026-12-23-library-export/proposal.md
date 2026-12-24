# Export and details in the library

## Why
Walking through the library at 390×844, 844×390 and 1440×900 showed that photos can be looked at, sorted into projects, turned and deleted there, but neither exported nor shared. To send a photo to somebody, a user has to find out which project it is in, open that project and look for the photo again; a photo without a project cannot be sent at all. Camera, lens and exposure are missing too, although the library can be filtered by them.

In the header of the viewer, the date is cut off on phones held upright ("Dec 22, 202…").

## What Changes
- "Export" for the selected photos of the library and for the photo in the viewer, with the same dialog and share sheet as in a project.
- Photos are exported with the edits of the project they were added to last. As the library shows them without edits, the dialog says so and offers to leave them out.
- "Details" in the viewer: capture date, camera, lens, exposure and all data of the file.
- The viewer turns photos with buttons in the lower row, so that the date and the position fit in the header.
- Short texts in the selection bar of phones, which now has six actions.

## Impact
- `export_jobs.project_id` becomes optional. Existing SQLite and PostgreSQL databases are changed at the start.
- `POST /v1/export-jobs` accepts no `project_id` and the setting `include_edits`.
