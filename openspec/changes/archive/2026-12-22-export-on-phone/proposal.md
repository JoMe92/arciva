## Why

A walkthrough at 360×640, 390×844 and 844×390 showed four obstacles between a phone user and an exported photo:

- "Export" is greyed out until a photo is selected, and nothing says so.
- One photo arrives as a ZIP archive. A phone has to unpack it before the photo can be used, and it does not reach the photo library.
- Choices such as "Original size" and "Also create contact sheet" are 20 px high.
- A block about ZIP archives and hosted deployments takes a quarter of the screen.

## What Changes

- Without a selection, Export applies to all photos shown, and the dialog says so.
- One photo without a contact sheet is delivered as the image itself.
- After such an export the photo can be handed to the share sheet of the device, where it can be saved to the photo library.
- Every choice in the dialog has a row of at least 44 px on touch screens. The text about the download is one sentence.
- Short exports finish sooner: the first status checks follow quickly, and already compressed images are stored in the archive as they are.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-export`: single photo, sharing.
- `mobile-photo-workflow`: export without a selection, size of choices.

## Impact

- Worker and API: `artifact_filename` and the media type of the download may be those of an image.
- Frontend: export dialog, bottom bar.
