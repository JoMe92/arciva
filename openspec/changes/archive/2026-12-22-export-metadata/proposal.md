## Why

Exported photos are rendered from pixels and lose everything the camera wrote: capture time, camera, lens, exposure values, and the copyright and keywords of the owner. Other photo apps then sort them by export date. An unedited PNG or TIFF is copied instead and keeps all of it, including the place where it was taken, without a word in the export dialog.

## What Changes

- Exports contain capture data, copyright, title, description and keywords of the original.
- The place is left out unless the user chooses "Include location" in the export dialog. This also applies to copied files.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-export`: metadata of exported files.

## Impact

- Worker: one exiftool process per export job. Exiftool already is a dependency.
- API: optional field `include_location` in the export settings, false by default.
- Frontend: a checkbox in the export dialog, stored in presets.
