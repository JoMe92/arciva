## Why

Measured on a Raspberry Pi 5 with a 24 MP photo: exporting takes up to 9 seconds per photo as PNG and 2.5 seconds as TIFF, almost all of it in the encoder of Pillow. During an import, starting ExifTool costs 170 ms for every photo, the reading itself 4 ms.

A walkthrough also showed wrong dates:

- The time a file was last changed is used as the capture date, even if the file contains the real one.
- The server stores times in UTC but does not say so in its answers. The browser takes them for local time: a photo imported at midnight in Berlin has the import date "yesterday, 11 PM".

## What Changes

- Exports are encoded in Rust and written directly to the file.
- ExifTool keeps running between photos.
- The capture date is the time the camera noted; the date of the last change is only used if a file has no other. Photos already imported are corrected.
- Times in answers of the server name their time zone. Import dates are shown in the time zone of the device, capture dates as the camera noted them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-export`: speed of exports.
- `photo-import`: capture date.
- `photo-details`: time zones of capture and import dates.

## Impact

`arciva_imaging.render_photo` is replaced by `export_photo`. Pillow is no longer used for exported photos, only for contact sheets. No change to the database schema; the worker corrects stored dates when it starts.
