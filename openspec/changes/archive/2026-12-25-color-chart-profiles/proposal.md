## Why

Two photos of the same scene from two cameras differ in color, and Arciva takes the colors of a camera from a table that was measured with another copy of it, mostly in daylight. Photographers who need exact colors photograph a color chart, such as the ColorChecker Passport, and calculate a profile from it. Until now they need another program for that, and Arciva cannot use the result.

The same chart answers a second question: what does a film do with colors? If a film camera and a digital camera photograph the chart in the same light, the difference between both pictures is the look of the film. The profiles of the film studio are approximations, and measured profiles of single films were left out of it.

## What Changes

**First part: calibrate a camera**
- Arciva finds a ColorChecker Classic, also the one in the Passport, in an open RAW photo. If it does not, the user drags four corners.
- It shows the 24 patches beside the colors they should have, with the difference, and says what is wrong with the photo of the chart: too bright, uneven light, reflections, too small.
- It calculates a calibration from it, for one or several kinds of light, and applies it to the selected photos as an edit.
- The gray patches set the white balance of all photos taken in the same light.

**Second part: profile a film or another camera**
- A guided tool takes pairs of photos of the chart, digital and film, with several exposures, and makes a camera profile from them.
- The profile appears with the others in the "Profile" tool, for RAW photos of every camera.
- Each kind of light gets a profile of its own.

**Third part: lookup tables**
- Every photo can have a lookup table, with a strength. Users import `.cube`, `.3dl` and HaldCLUT files, or make tables of edits and of film profiles.
- Profiles can be saved as a lookup table (`.cube`) and calibrations as a DNG camera profile (`.dcp`).

## Impact

- New capabilities: color-charts, lookup-tables. Changed: camera-profiles
- New tables: `color_profiles`, `lookup_tables`. New fields in the edits: `ownProfile`, `calibration`, `neutral`, `lut`
- New crate `color-profiles` in Chroma Lab (`arciva-chroma-lab`), written in Rust. It finds charts and calculates profiles. No new Python dependency
- Affected code: native module, RAW decoding, developed previews, exports, project backups, editor, new page "Color profiles"

## Limits

- Only the 24 patches of the ColorChecker Classic at first. The SpyderCheckr and the ColorChecker SG have other colors and need their own values.
- Calibrations and profiles are for RAW photos. A finished JPEG has lost what they need.
- A film profile contains the film, its development and the scanner together. It has the colors of the film, not its grain or its glow.
- 24 patches do not contain the strongest colors. Neon light and bright flowers stay an estimate.

Research, measurements and architecture are in [design.md](design.md).
