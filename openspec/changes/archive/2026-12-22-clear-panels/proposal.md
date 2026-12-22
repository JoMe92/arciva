## Why

A walkthrough at 360×640, 390×844 and 1440×900 showed that the panels "Info" and "Project" hide what a photographer looks for behind technical data:

- "Info" has no camera, lens, aperture, shutter speed, ISO or focal length in its key data, although the photo file contains them. Instead it lists the folder on the server, the internal file name, file permissions and the version of ExifTool.
- Capture dates in the EXIF format are shown unformatted, and problems are shown as codes such as `EXIF_UNAVAILABLE`.
- "Metadata source" takes the most space, shows "Current configuration" twice, and can never work: it calls an address that the server does not have.
- "Project" contains the empty card "Folder view coming soon", and the date filter is below name, description, client, tags, totals and import. The button to add a tag wraps to its own line.
- The collapsed panels on the desktop have buttons that repeat others or lead nowhere ("Folders", "Import settings", "Dates", "Image Details settings").

## What Changes

- Key data starts with capture date, camera, lens and exposure. Values the file does not have are left out.
- The remaining metadata is in a closed section, without file system data. The server no longer sends the latter.
- Problems are described in words, and only if a user can see their effect.
- "Also in" lists the other projects of a photo, only if there are any. "Use adjustments" takes over the adjustments of that project and can be undone.
- "Project" starts with the date filter. Placeholders are removed, and on phones also the import card, as the grid has an import button.

## Capabilities

### New Capabilities
- `photo-details`: what is shown about a photo.

### Modified Capabilities
- `mobile-photo-workflow`: order and content of the project panel.

## Impact

Frontend panels, one filter in the response of `GET /v1/assets/{id}`. Stored metadata does not change.
