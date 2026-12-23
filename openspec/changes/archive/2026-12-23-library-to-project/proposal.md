## Why

In a walkthrough on a phone and a desktop, photos selected in the library could only be deleted. To put them into a project, a user has to leave the library, open the project and find the same photos again in its import dialog. An open photo without a project even says so: "Open a project and import it from the library". There is no way to collect photos found by a search.

Albums were considered. A project already collects photos from everywhere, a photo can be in several projects, and nothing is copied. A second, almost equal concept would make the application harder to understand.

Adding 500 photos to a project also takes 2.7 seconds on a Raspberry Pi 5, because the server handles each photo on its own.

## What Changes

- "Add to project" for selected photos and for the open photo, with the choice of an existing or a new project.
- Ratings and edits from another project can be kept.
- A message confirms the result and leads to the project.
- The server links photos together instead of one after the other.
- Dialogs take the focus, close with Escape and give the focus back.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-library`: photos go to a project directly from the library.
- `overlay-presentation`: focus and Escape in dialogs.

## Impact

`POST /v1/projects/{id}/assets:link` accepts `inherit_latest`. The choice of a project is shared with the page for photos shared from other apps.
