## Why

iPhones take photos as HEIC by default, some Android phones and cameras can as well (also named HEIF or HIF). Arciva accepts such files and stores them, but cannot read their pixels: the photo stays without a picture forever, cannot be edited, and an export fails. Measurements with 5,000 photos on a slowed-down phone showed no other weak spot: every page is there within about a second.

## What Changes

- HEIC, HEIF, HIF and AVIF photos are read during import, with their orientation, color profile and capture date. They get the same previews, zoom, adjustments and exports as other photos. The original stays as it is.
- The decoded photo is kept once as a JPEG in full size, like the preview of a RAW photo, because decoding takes much longer than reading a JPEG. Exports are made from the original.
- HEIC photos imported earlier get their picture after the update.
- On computers, the file dialog also offers these files and RAW files, which some systems do not count as images.

## Impact

- New dependency: `pi-heif`, a decoder without encoders, as a package for x86 and ARM
- Affected specs: photo-import
- Affected code: worker, derivatives, export, import buttons
