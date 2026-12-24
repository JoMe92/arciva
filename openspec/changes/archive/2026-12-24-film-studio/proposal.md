## Why

Photos on film reach Arciva as scans: negatives with an orange base, with holder and perforation around the picture, and without date, camera or exposure. Until now they had to be inverted, cropped and tagged in another program.

Other programs agree on what is needed. darktable (negadoctor) and Negative Lab Pro take the film base from the clear edge, work on the logarithmic scale of film, and separate the scan from the print. Negative Lab Pro and SmartConvert find the frame themselves, offer profiles, and let a roll share values. Negative Lab Pro and AnalogExif store film, camera and development.

## What Changes

- A film studio in each project: a mode with its own tab and a bar that develops all scans at once.
- Development of color negatives, black and white negatives and positives as the first step of the edits, in the browser for the preview and in `native/src/film.rs` for exports, with shared examples as tests.
- Automatic frame with straightening, film base, tones and color balance.
- 14 development profiles, own approximations, with a preview on the open photo.
- Film data for one or many photos, for search, details, exports and backups.

## Impact

- New: specification `film-studio`, `POST /v1/projects/{id}/assets/film-analysis`, `POST /v1/image-hub/assets:film`, `GET /v1/image-hub/film-data`, column `assets.film`.
- Not included: removal of dust with an infrared channel, measured profiles of single films, and developed pictures in the library, whose photos have no edits of a project.
