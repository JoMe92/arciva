## Why

Opening a project builds all slider values for every edited photo, including photos that
never appear on screen. The first page and the complete list repeat the same work.

## What Changes

- Keep the compact edits from the list. Read full values synchronously for the open photo,
  the grid and strip windows, their neighbours and explicit actions.
- Bound reuse of expanded values per project. Keep the edits themselves, including waiting
  changes, independently of eviction. Preserve the basis for conflict resolution.
- Check how many conversions the workspace actually needs when opening a large project,
  and verify that a selection beyond the window still receives its edits.

## Impact

The shared project workspace in the browser, desktop and phone apps implements this
part of project-photo-list and photo-adjustments. The list, renderer, outbox, server
and saved edit formats stay the same.

## Measurement

The workspace test in [openLargeProject.test.tsx](../../../frontend/src/features/workspace/__tests__/openLargeProject.test.tsx)
opens 50,000 synthetic files as 25,000 RAW and JPEG pairs. Every fifth file has an
exposure adjustment. On the Raspberry Pi 5 with a 1280 × 844 test window, the previous
workspace expanded 10,040 non-null recipes through the first page and complete list.
The new workspace expanded 21 on the first page and reused them on the complete list.
The measurement counts calls to the real converter with simulated server answers in
jsdom. It measures conversion work only. List processing, image decoding, network time
and end-to-end rendering need separate measurements.
