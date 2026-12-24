## Why

Walkthrough of details, date filter and library (390×844, 1440×900) with the 23 photos of the test project:

- 22 of them have no capture date, because the program that sent them removed it. The details say "Unknown", and nothing can be done about it.
- The library groups such photos under the day of the import. The date tree of a project shows 22 photos under one day of 2026.
- Scans of film and photos of a camera with a wrong clock have the same problem: they are sorted, found and exported with a wrong date.

Speed was measured as well and needs no change: the next photo is there 33 ms after a swipe, also on 4G, and a slider shows 30 images per second.

## What Changes

- The capture date of one or many photos can be set, moved by a time span, or taken from the file again.
- It works from the details of a photo, the menu of a project and the selection in the library, and can be undone.
- Exported photos carry the corrected date. The original file is never changed.

## Impact

- Affected specs: photo-dates (new), photo-export
- Affected code: `POST /v1/image-hub/assets:date`, export metadata, library, workspace, details
