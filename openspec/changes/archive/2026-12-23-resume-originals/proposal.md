## Why

Walkthrough on phones (320×568 to 844×390) and of the settings:

- On a phone with 360×640, the first photo of the library starts at 35 % of the height. One row only says "All photos" and holds "Select".
- The download of all originals is the backup of the library. It can have a hundred gigabytes and take hours, and after an interruption the browser has to start again from zero.

## What Changes

- "Select" moves into the first row of the library, and the row "All photos" appears only while a search or filter needs the number of results.
- An interrupted download of all originals continues where it stopped.

## Impact

- Affected specs: photo-export, adaptive-layout
- Affected code: `GET /v1/image-hub/originals.zip` (ranges), ZIP writer, controls of the library
