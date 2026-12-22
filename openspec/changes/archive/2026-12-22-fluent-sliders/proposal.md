## Why

While a slider moves, the photo visibly trails behind the finger on the Raspberry Pi. The render time in the browser is the limit. For a 1440 px preview the renderer needs (median, browser and server on the same Raspberry Pi):

| Effect | Time |
| --- | --- |
| Exposure | 94 ms |
| Rotate | 235 ms |
| Sharpen | 235 ms |
| Denoise | 271 ms |

Larger previews (2048 px) have twice as many pixels and are slower still.

## What Changes

- While a slider moves, the photo is rendered in a smaller size.
- As soon as the slider rests or is released, the photo is rendered in full size.
- The new renderer version combines exposure, color and curves into one table, and its WASM build uses SIMD.
- The worker no longer logs every render.

## Capabilities

### New Capabilities
- `photo-adjustments`: feedback while adjusting a photo.

### Modified Capabilities

None.

## Impact

- Frontend: render worker, its client and the detail view.
- Renderer version in the frontend and in the native module for exports, so both still give the same result.
- Safari before 16.4 is no longer supported.
