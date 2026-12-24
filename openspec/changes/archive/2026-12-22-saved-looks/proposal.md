## Why

A walkthrough of the Edit tab at 360×640, 390×844, 844×390 and 1440×900 showed only single sliders. A finished look can be copied from one photo to others, but it is lost when the project is left, and on a phone a user first has to find a photo that has it. Repeating a look is the most frequent step when editing a series, so it should take one tap.

## What Changes

- "Looks" becomes the first tool of the bar on phones and the first card on the desktop.
- A few looks are built in, so that the tool is useful from the start.
- The edits of the open photo can be saved under a name, used in every project and on every device of the user, and deleted.
- Applying a look replaces the edits of the photo, or of the selection with "Batch", in one step that can be undone. Crop and geometry stay.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-adjustments`: saved looks.

## Impact

New table `looks` (created on start, nothing to migrate), new endpoints `/v1/looks`, Edit tab. Rendering is unchanged.
