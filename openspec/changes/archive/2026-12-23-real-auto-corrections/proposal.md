## Why
"Auto" never looked at the photo. Every photo got the same values (exposure +0.2, contrast 1.1, temperature 0.1), also bright and warm ones, and "Crop and align" only removed a rotation. On phones, the single corrections were missing, and a failure was silent.

## What Changes
- Brightness, colors and lines of each photo are analysed in Rust, and only what needs it is corrected.
- "Straighten" turns a tilted photo and crops it without empty corners. A crop that somebody chose stays.
- "Auto" buttons in the exposure and color tools, and "Straighten" in the crop tool, on every device.
- A message says what was corrected, with undo, or that there is nothing to correct.
- **BREAKING** `POST /v1/projects/{id}/assets/quick-fix:apply` is replaced by `POST /v1/projects/{id}/assets/suggested-adjustments`, which saves nothing.

## Capabilities
### Modified Capabilities
- `photo-adjustments`: automatic corrections depend on the photo.

## Impact
`native/src/auto.rs`, `backend/app/services/suggestions.py`, `routers/assets.py`, `useAutoAdjust.ts`, `autoActions.ts`, `QuickFixPanel.tsx`.
