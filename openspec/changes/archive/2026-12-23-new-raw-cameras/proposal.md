## Why

Cameras that came out after the LibRaw that Arciva uses were developed wrongly without a word: pale colors for the Fujifilm X-E5 and GFX100RF, a plain gray picture for the Canon EOS R6 Mark III, and a green border on small RAW files of the Sony A1 II.

## What Changes

- Colors of 11 new cameras are part of Arciva until LibRaw brings them.
- Black and white are measured if the file gives impossible values.
- The edge that the camera hides is also cut off if LibRaw develops the photo.
- A camera that nobody has measured gets the colors of a similar one, and the profile tool says so.

## Impact

- Affected specs: photo-raw
- Affected code: RAW adapter, profiles route, profile tool
