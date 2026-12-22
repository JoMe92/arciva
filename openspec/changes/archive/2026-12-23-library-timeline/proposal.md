## Why

A walkthrough of the library with 5,000 photos at 360×640, 390×844, 844×390 and 1440×900 showed:

- While scrolling, nothing tells which month the photos are from. Photos are loaded in steps of 100, so the scroll bar only covers a small part, and reaching a photo from two years ago takes dozens of swipes.
- On a phone in landscape, header, search, title and bottom bar take more than half of the height. One and a half rows of photos remain. The workspace already moves its navigation to the side there.
- Photos without a capture date are sorted into the day of their import in UTC. A photo imported at 00:10 in Berlin is listed under the day before.

## What Changes

- The remaining photos load in the background, so that the scroll bar covers the whole library.
- While scrolling through many photos sorted by date, a handle at the edge shows the month. Dragging it leads to any date within a second.
- While the list moves fast, tiles are placeholders. Otherwise the photos passed on the way are loaded before those at the destination: 15 seconds after dragging for one second on a phone.
- The server needs less time per thumbnail.
- On screens with little height, the main navigation is at the side and the library puts search, count and "Select" in one row.
- Import days follow the time zone of the server (`TZ`).

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-library`: jump to a date, import day.
- `adaptive-layout`: main navigation on low screens.

## Impact

Library, start page, archive, trash and share page. No change to the database or the API.
