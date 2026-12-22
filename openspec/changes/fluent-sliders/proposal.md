## Why

A walkthrough with a dragged exposure slider on the Raspberry Pi (photo 1440×1080, browser and server on the same device) shows a new image only every 57 ms, up to 89 ms. The photo visibly trails behind the finger. Larger previews (2048 px) have twice as many pixels and are slower still.

## What Changes

- While a slider moves, the photo is rendered in a smaller size.
- As soon as the slider rests or is released, the photo is rendered in full size.
- The worker no longer logs every render.

## Capabilities

### New Capabilities
- `photo-adjustments`: feedback while adjusting a photo.

### Modified Capabilities

None.

## Impact

- Frontend only: render worker, its client and the detail view.
