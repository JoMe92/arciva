## Why

Walkthrough with a 24 megapixel photo (phone 390×844 @3x, desktop 1440×900) and measurements on a Raspberry Pi 5:

- A photo can be magnified four times, but what is magnified is the preview with 2048 pixels. Whether the eyes are in focus cannot be seen, although this decides which photo of a series is kept.
- A pinch, a double tap and the mouse wheel zoom into the middle, not to the place where the fingers or the pointer are. The place has to be searched afterwards.
- Import needs 190 ms and an export with adjustments 650 ms per photo, both in Rust. Nothing to do there.

Sending the whole photo would need 8 MB, and 100 MB of memory on the phone for its pixels.

## What Changes

- While a photo is magnified beyond its preview, the visible part comes from the original in the resolution of the screen, with all adjustments. Rust renders it, and the server keeps the finished photo for a minute, so that moving around is fast.
- Zooming goes to the fingers or the pointer, and two fingers also move the photo.
- The zoom reaches at least the real pixels of the photo.

## Impact

- Affected specs: photo-derivatives, mobile-photo-workflow
- Affected code: native module, `POST /v1/assets/{id}/region` (new), detail view
