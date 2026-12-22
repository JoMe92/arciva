## Why

A walkthrough (phone 390×844, desktop 1440×900) shows that a photo can only be cropped to a centred aspect ratio:

- There is no frame on the photo. A frame exists in the code, but it is never shown and its position is never stored.
- "Apply Crop" and "Re-Crop" only lock the buttons. They suggest a step that does not exist.
- On the phone the controls are far below the photo, so the effect of a tap is out of sight.
- "Horizontal" turns a portrait photo into a landscape crop. "Original" stores a crop although nothing is cut off.
- A straightened photo keeps smeared corners.
- With "Batch" on, one changed slider overwrites every other adjustment of the selected photos, including their crops. When several photos are changed quickly, only the last change is saved.

## What Changes

- "Crop photo" opens a crop mode with a frame that can be moved and resized.
- Aspect ratio, straightening, turning the frame, Reset, Cancel and Done are directly below the photo.
- The frame never leaves the photo, so there are no smeared corners.
- The frame is stored with the other adjustments and used in the preview and in exports.
- Cropping is one step in the undo history.
- An adjustment for several photos only changes the group it belongs to, and every changed photo is saved.

## Capabilities

### New Capabilities
- `photo-crop`: choosing the visible part of a photo.

### Modified Capabilities

None.

## Impact

- Frontend: workspace, Quick Fix panel, detail view.
- API and renderer already support a frame (`crop.rect`). No migration is needed.
