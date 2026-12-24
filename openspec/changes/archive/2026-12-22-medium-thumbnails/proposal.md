## Why

Measured on a phone screen (390×844 at 3x) with 24 Mbit/s: opening a project of 23 photos for the first time takes about 2 s and loads 3.4 MB. A tile is 128 px wide and needs 384 real pixels. The server only has 256 px, which is too little, and 1024 px, which is about seven times the pixels needed. So every tile loads the large file. Away from home, over a mobile connection, this is the longest wait in the app.

The start page has the opposite problem: covers are always loaded with 256 px and enlarged to 513 px on a phone and up to 1595 px on a sharp desktop screen, so they look blurred.

## What Changes

- A third grid size with a long edge of 512 px, made in the same Rust step as the others.
- Grids offer all three sizes, and the browser picks the smallest that looks sharp.
- Covers on the start page and in the archive offer the same sizes.
- Older photos get the new size in the background after the update, made from the preview that already exists instead of the original.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-derivatives`: sizes for grids.

## Impact

About 65 kB more storage per photo. New field `medium_url` in the API. Until an older photo has the new size, its tile looks and loads as before.
