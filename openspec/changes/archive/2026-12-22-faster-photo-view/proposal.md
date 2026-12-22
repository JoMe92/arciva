## Why

Measured on a phone screen (390×844 at 3x, 24 Mbit/s), opening an edited photo from the grid starts 22 requests at once: the photo itself, both neighbours and the 256 px thumbnails of the whole strip. The photo is complete after about 0.6 s and shows its edits after about 0.9 s, so a user first sees it unedited and then sees it jump. The parts that slow it down are not needed at that moment:

- The strip and the placeholder load 256 px files, although the grid has just shown the same photos in 512 px.
- The neighbours compete with the photo the user is waiting for.
- The renderer starts only when the first edited photo is open.

Two defects add to this:

- Photos without a capture date start exiftool every time they are opened, because the missing date counts as "not read yet". The request takes 124 ms instead of about 10 ms.
- While the details of a photo load, its known edits are replaced by "no edits". The photo is drawn unedited, and a slider moved in that moment would start from there and overwrite the saved edits.

## What Changes

- The strip and the placeholder reuse the image the grid has shown. The placeholder is sharper as well.
- Neighbours are loaded after the photo.
- The edits known from the list are used until the details arrive.
- Metadata is read once per photo.
- The renderer is started while the user looks at a grid that contains edited photos.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-derivatives`: order in which images are loaded when a photo is opened.

## Impact

Frontend, and the request for the details of a photo.
