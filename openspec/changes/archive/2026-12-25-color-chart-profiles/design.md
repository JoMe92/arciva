State of the research: 24 December 2026. It was built on 25 December 2026. Where the result differs from this concept, "What was built" counts.

## What was built

| Concept | Built |
| --- | --- |
| Edits refer to profiles, which never change | Edits contain the values, so profiles can be changed and deleted. See [ADR-0015](../../../../../docs/architecture/adrs/ADR-0015-values-in-edits.md) |
| Tables `color_charts` and `color_profiles` | `color_profiles` with the measured charts in it, and `lookup_tables` |
| `POST /v1/color-profiles/calibration` | Part of the answer of `color-chart`, as it needs no time |
| Reading `.cube` files is left out | Built, with `.3dl` and HaldCLUT, and tables from edits |
| Look "Faithful" | Not built. The profile "Faithful" of Canon is another one |
| Film profiles wait for real photos | Built and tested with simulated films, as real photos do not exist yet |
| Checklist for taking the photos, suggested pairs | A text with tips. The user chooses the pairs |
| Limit for other charts | A misfit of 0.15. Real charts had 0.064 to 0.103 |
| Below 0.3 s to find a chart | 0.12 to 0.18 s at 1600 px on the Raspberry Pi 5, 0.29 s at 3200 px |

Drawn charts were found and read right in 124 of 132 pictures that were not too bright, and never in a wrong place. The number is that of the crate `color-profiles`, `cargo run --release --example find`. Charts 5 % to 25 % of the width were all found, those of half the width in 9 of 12.

## In short

| Question | Answer |
| --- | --- |
| Does this exist already? | The calibration does, in several programs. A guided way from film and digital photos of a chart to a profile was not found. |
| Can Arciva find the chart by itself? | Yes. The detector of OpenCV showed that it works, and its results can be checked with the colors of the chart. Ours is written in Rust and is compared with it. |
| Where is it calculated? | In Rust, in a new crate of Chroma Lab that knows nothing about Arciva |
| Does it need a new color engine? | No. Both results fit into the camera profiles that Arciva has. |
| How many lights does a **camera** need? | Two: daylight and halogen. Sun, clouds and shade can share one. LED and fluorescent lamps are better with their own. |
| How many photos does a **film** need? | Five exposures of the chart for each light. One is not enough. |

**Recommendation:** build it in three steps that can be released on their own: calibration, film profiles, files for other programs.

## Two tasks, one tool

| | Calibration | Film profile |
| --- | --- | --- |
| Question | What are the true colors? | What does this film make of them? |
| Goal | The published values of the chart | The scan of the film |
| Needs | One RAW photo of the chart for each light | RAW photo and film photo of the chart, five exposures |
| Result | A matrix of six numbers | Tone curve, matrix and corrections by hue |
| Belongs to | One camera | All cameras, better if they are calibrated |
| For whom | Everybody with a chart | People who like to experiment |

Finding the chart, reading the patches and judging the photo are the same for both.

## What Arciva has already

| Exists | Use |
| --- | --- |
| `LinearPhoto` in `native/src/raw.rs`: colors of the sensor as linear Rec. 2020 | The patches are measured here, before any curve |
| `_color_matrix` in `adapters/raw_py.py`: the matrix of the camera from LibRaw | What a calibration corrects |
| `native/src/profile.rs`: a profile is a matrix, a tone curve and corrections by hue, calculated once for a grid of 57³ colors | Takes both results without another step for each pixel |
| `tools/camera_profiles/fit.py`: finds these values from RAW photos and the JPEGs of the camera | The same calculation, with patches instead of photos |
| Film studio (`native/src/film.rs`): turns a scan into a positive | Gives the target for color negatives |
| "Profile" tool, developed previews, looks, exports | Show and use the result |

A calibration is written as the six values `matrix` of a profile: shares of the other two channels, so that gray stays gray. Two such matrices, one after the other, are again one of this form. So a calibration is multiplied with the chosen look before the grid is calculated, and costs nothing per pixel.

## What others do

| Program | What it does | What we learn |
| --- | --- | --- |
| [Calibrite PROFILER](https://calibrite.com/learning-centre/calibrite-profiler-camera-dng/) | Finds the chart in a DNG, otherwise the user drags the corners. Makes DCP for one or two lights, and ICC. | Automatic first, corners as the way out. Demands on the photo: at least 10 % of the width, in focus. |
| [DCamProf](https://torger.se/anders/dcamprof.html) | The most thorough free program, for the command line | The classic chart is hard to beat for general profiles. Good reference values matter more than many patches. Better too smooth than too exact. |
| [darktable](https://docs.darktable.org/usermanual/5.8/en/module-reference/processing-modules/color-calibration/) | Calculates a matrix from a chart in the photo and shows the Delta E. `darktable-chart` makes a style from a chart. | Calibration can be part of the normal editing |
| [spektrafilm](https://github.com/andreavolpato/spektrafilm) | Simulates film from the data sheets of the makers. GPL 3, data CC BY-SA 4.0 | Another way to film looks. Its code cannot become part of Arciva, which has the MIT licence. |
| [colour-science](https://github.com/colour-science/colour) | Library with the values of the chart, BSD 3-Clause | Source of the reference values |

The manual of darktable could not be opened, only its summary in the search. No program was tried out for this concept.

## Finding the chart

**Detector: our own, in Rust.** The task is narrow: dark frame, 24 squares in a grid of 4 × 6, known colors. The steps are a local threshold, outlines, squares of similar size, a grid through them, and the colors as the judge.

OpenCV has such a detector in its [main package](https://github.com/opencv/opencv/pull/26906) since version 5, without a neural network. It is the measure for ours, but no part of Arciva: it would bring 90 MB and FFmpeg, its package for the Mac needs macOS 15 while Arciva runs from macOS 14 on, and it does not run in our WebAssembly. The numbers below are those of OpenCV with our check of the colors. **Our detector has to reach them with the same pictures. If it does not, OpenCV is the way back.**

The [detector of colour-science](https://pypi.org/project/colour-checker-detection) uses YOLO from Ultralytics for its better method, under AGPL, which does not fit to Arciva.

**Then the colors decide.** The detector only knows a grid of 4 × 6 fields. Arciva reads the fields in all four directions and calculates how well one matrix explains the known colors. This tells which way the chart is turned, and refuses other charts.

Order of the search: the whole picture, then closer parts if the user asks for it, then four corners to drag. Corners can always be corrected.

### Measured with real photos

16 pictures from Wikimedia Commons, long edge 1100 px:

| Pictures | Found |
| --- | --- |
| 4 with a whole ColorChecker Classic, 3 of them in an open Passport, the fourth only 5 % of the width and with two patches covered by a clip | 4 of 4, in the right direction, the small one with the closer search. In the Passport always the right side, not the one with the creative patches. |
| 3 with a SpyderCheckr (same grid, other colors) | Grid found, refused by its colors |
| 9 without a whole chart, some with a part of one | None |

The gap between right and wrong is small in finished JPEGs: right charts missed the known colors by up to 0.13, the one with covered patches by 0.16, and the SpyderCheckr by 0.22 or more. In linear colors it should be wider, because curve and look of the camera are missing. Four charts are too few to fix a limit.

### Measured with drawn scenes

A drawn chart among random shapes, 1600 × 1067 px, up to 20 scenes each. "Read right" means that the patches had the right colors.

| Chart | Read right |
| --- | --- |
| 12 % to 85 % of the width | 89 % to 100 % at the first look, 100 % with a closer one |
| 25 %, turned by any angle, oblique, blurred, two stops too dark, or in warm light | 100 % |
| 7 % of the width | 14 % at the first look, 100 % with a closer one |
| 5 % of the width | 0 % at the first look, 5 of 5 with a closer one |
| 25 %, 1.3 stops too bright | 0 %, refused, because the light patches are white. This is right, but has to be explained. |

One look took about one second on one core of the Raspberry Pi 5, a closer search up to 20 seconds. So the closer search needs a button, and nothing of it runs at import.

## Reading the patches

1. Straighten the chart with its four corners, in the linear photo.
2. Take the median of the middle of each patch.
3. Compare with the published values of the chart, brought from D50 to D65.

The makers changed the pigments in November 2014. Both editions differ by 0.9 on average and by 2.0 at most (Delta E 2000). The user chooses the edition, with the new one as the default. Charts also fade, so the tool says that old ones are less exact.

| Check | Message |
| --- | --- |
| A patch reaches the limit of the sensor | Too bright, take it again one stop darker |
| The gray patches do not become evenly darker | Uneven light or a reflection |
| Values spread within a patch | Reflection, dirt or noise |
| Patches are smaller than about 10 px | Too small, go closer |
| One patch is far off, the others fit | Something covers it. It can be left out. |

## Calibration

**Calculation:** six values that make the difference to the known colors (in CIELAB) as small as possible, with less weight on outliers. This is a small problem of least squares and needs no library.

**More freedom is not worth it.** A root-polynomial correction is somewhat better in [comparisons](https://doi.org/10.3390/jimaging9100214) (1.19 instead of 1.62 on average), and does not depend on the exposure. In our simulation it won 0.2. With a little noise and glare, about half of that was left. It also does not fit into the profiles. A free table from 24 colors would guess everything between them.

### Which lights

Simulated with the measured sensitivity of a Nikon D5100, calibrated with 24 patches, tested with 99 other colors. The numbers are the average Delta E 2000. "As today" is a matrix for a slightly different copy of the camera. That difference is invented, so this column only shows the direction.

| Light | As today | Calibrated in daylight (D65) | Calibrated in this light |
| --- | --- | --- | --- |
| Sun, D50 | 1.8 | 1.6 | 1.4 |
| Clouds, D65 | 1.7 | 1.4 | 1.4 |
| Shade, D75 | 1.7 | 1.5 | 1.5 |
| Halogen | 3.0 | 2.9 | 1.4 |
| Fluorescent, FL2 | 1.8 | 2.0 | 1.4 |
| Fluorescent, FL11 | 1.7 | 1.8 | 1.1 |
| LED, B3 | 1.7 | 1.7 | 1.1 |

This leads to:

- **One photo in daylight is enough for sun, clouds and shade.** These lights differ in white balance, which the camera corrects, but hardly in the matrix.
- **Halogen needs its own.** Here the gain is large. Between both, Arciva mixes by color temperature, as the [DNG format](https://android.googlesource.com/platform/external/dng_sdk/+/e26fa7d/source/dng_color_spec.cpp) does.
- **Lamps and flashes can have their own**, chosen by hand, because the color temperature does not describe their light.
- **Expectations:** in daylight the gain is small for a camera that LibRaw knows well. It is larger for new cameras with borrowed colors, for artificial light, and to match two cameras.

### White balance

The white balance is not part of the calibration, as it changes from photo to photo. The second patch of the gray row gives three factors, `white`, for all photos in the same light. They are applied to the linear colors, together with the exposure, and so also cost nothing per pixel.

### Calibration and look

The calibration comes before the look. "Arciva Standard" is meant to please, so its colors differ from the chart on purpose. Whoever copies paintings or products needs a new look, **Faithful**, with a tone curve and nothing else. The Delta E in the tool is always that of the calibration, before the look, and says so.

## Film profiles

**Principle:** the calibrated RAW photo says which light came from each patch. The scan says what the film made of it. The profile is the way from one to the other.

### How many photos

Two invented films, calculated with overlapping layers, their own curve for each color and impure dyes, so not with the formula of our profiles. The chart was "photographed", with noise, and the profile tested with 99 other colors at many brightnesses. Average difference (OkLab × 100, similar to Delta E), first number for a vivid slide film, second for a soft cross-processed one:

| | Exposures exact | Exposures wrong by about ¼ stop |
| --- | --- | --- |
| Without a profile | 3.2 / 4.1 | |
| 1 exposure | 1.1 / 1.1 | 2.9 / 3.4 |
| 3 exposures (−2, 0, +2) | 0.4 / 0.4 | 3.9 / 0.9 |
| **5 exposures (−3 to +2)** | **0.4 / 0.4** | **0.5 / 0.4** |

- **Five exposures**, because old shutters and apertures are not exact. With five, Arciva can find the true exposure of each photo. With fewer, it takes the error for a property of the film.
- **The profiles of Arciva are sufficient.** With five exposures, a free table (thin plate spline) reached 0.4 to 0.6 and suffered more from wrong exposures (0.9 to 1.4). A table on top of the profile improved it by less than 0.1. A matrix with three curves alone was worse (0.6 to 1.1).
- Calculating took one to two seconds in Python on the Raspberry Pi. Rust should be clearly faster, which was not measured.

This is a simulation. Whether real films behave as well is the first thing to test before the second part is built.

### Which lights

A film has no white balance: daylight film becomes orange in the light of a lamp. That belongs to its look, so each light gets its own profile.

| Set | Lights | Photos on film |
| --- | --- | --- |
| Start | Sun around noon | 5 |
| Usual | also clouds or shade, and halogen | 15 |
| Full | also flash, evening sun, LED | 30, nearly one roll |

Unlike the numbers for cameras, this table is a judgement and was not measured. The profiles are shown as one film with several lights. Arciva does not mix them, and suggests one by the color temperature of the photo.

### How to photograph

The tool shows this as a list to tick, and can be left and continued, because the film has to be developed in between.

1. Chart flat, facing the light at an angle, without reflections, at least a quarter of the width.
2. Both cameras on the same place, one directly after the other. The light must not change between them.
3. On film: the measured exposure, then −3, −1.5, +1 and +2 stops. Change the time, not the aperture. For slide film −2, −1, +0.5 and +1 are probably better, as it holds less. This was not measured.
4. Digital: one RAW photo at the measured exposure, without any white patch being clipped. More are not needed, as a sensor is linear.
5. Scan all photos with the same settings, without automatic colors.
6. Negatives: develop one in the film studio, and use its development for all others. Otherwise the studio evens out what is to be measured.

The digital photo gets its white balance from the gray patches, so the setting of the camera does not matter. The color that the film gives to this light then is part of the profile, and the profile fits photos with a correct white balance in similar light.

### Other cameras

The same tool can copy the look of another digital camera: its JPEG takes the place of the scan.

## Data

| Table | Content |
| --- | --- |
| `color_charts` | One chart in one photo: owner, photo, edition, four corners, the 24 colors, light, result of the checks |
| `color_profiles` | Owner, name, kind (`calibration` or `film`), camera or film, light, values, quality, day |

Both belong to one account. A saved profile never changes: "Calculate again" makes a new one. So a finished photo keeps its look, and previews can be stored under the number of the profile. Deleting a profile only hides it as long as edits use it. The charts keep their numbers when the photo is deleted.

New in the edits, next to `profile`:

| Field | Content |
| --- | --- |
| `profile` | as today, or the number of an own profile |
| `calibration` | number of a calibration. The server chooses or mixes its lights by the white balance of the photo. |
| `white` | three factors from the gray patch |

They are saved, undone, copied and exported like all edits. A project backup contains the profiles that its photos use.

**Only when the user applies it.** Applying a calibration to all photos of a camera would change finished work and all stored previews. The user applies it to the open photo, the selection, or all photos of this camera in the project, in one step that can be undone. Creating a calibration changes no photo.

## API

| Request | Purpose |
| --- | --- |
| `POST /v1/assets/{id}/color-chart` | Find the chart, or read it at the given corners. Answers with corners, colors and checks. |
| `POST /v1/color-profiles/calibration` | Calculate from one chart for each light |
| `POST /v1/color-profiles/film` | Calculate from pairs of charts |
| `GET /v1/color-profiles`, `PATCH`, `DELETE` | List, rename, hide |
| `GET /v1/color-profiles/{id}/file?format=cube` | Third part |

Existing requests for developed previews get `calibration` and `white`.

## Speed

| Work | How often | Today or measured | Goal on the Raspberry Pi 5 |
| --- | --- | --- | --- |
| Develop a photo with calibration or profile | For each photo | Rust, one grid for all pixels | No slower than without |
| Find the chart in the whole picture | Once for each chart | OpenCV: about 1 s on one core | Below 0.3 s |
| Search closer | On request | OpenCV: up to 20 s on one core | Below 2 s, on all cores |
| Read patches, calculate a calibration | With every move of a corner | Python, not measured alone | Below 50 ms, so that the numbers follow the finger |
| Calculate a film profile | Once for each light | Python: 1 to 2 s | Below 0.5 s |

The first line matters most, and it does not depend on where the profile was calculated. Rust pays off for the others, and by saving OpenCV. The goals are not measured yet.

## Where it goes in the code

**Chroma Lab** (`arciva-chroma-lab`) gets a second crate, `color-profiles`, beside `quickfix-renderer`. It takes linear colors and returns numbers. It knows no RAW files, no accounts and no database.

| Module | Content |
| --- | --- |
| `chart` | Find, turn, straighten, measure and judge |
| `reference` | Values of both editions, with the licence notice of colour-science |
| `calibrate` | Six values from one chart, mixing two lights |
| `profile` | The model of a profile and its grid, moved from `native/src/profile.rs`, because calculating a film profile needs it too. Own values as an argument, calibration and white balance before the grid. |
| `fit` | Film profile from pairs of charts, after `tools/camera_profiles/fit.py` |
| `files` | `.cube` and `.dcp` |

A crate of its own keeps the renderer small, which every browser loads (0.6 MB today). WebAssembly for this crate is possible and loaded only in the tool, if following the corners over the network turns out to be too slow. The server then has to send the linear colors around the chart, as the preview already contains the look.

**Arciva** uses it like the renderer today: `native/Cargo.toml` names the same tag of Chroma Lab for both crates.

| Part | Place |
| --- | --- |
| Bridge to Python | `native/src/lib.rs`: functions of `LinearPhoto` that call the crate |
| Charts and profiles of an account | `services/color_profiles.py`: permission, saving, messages. No calculation. |
| Built-in profiles | `native/src/profiles.json` stays, and is given to the crate |
| Memory of the grids | `native/`, with the values of a profile as the key instead of its name |
| Python tools | `tools/camera_profiles` stays for the looks of the makers. Its results test the crate, as `profile_cases.json` does today. |
| Requests | `routers/color_profiles.py` |
| Interface | "Color chart" in the "Profile" tool, and a page **Color profiles** for own profiles and the film tool |

Four places need care:

- **Accounts:** previews are stored by the content of the photo, which several accounts can share. An own profile must be checked against the account before a stored preview is sent.
- **Isolated decoding:** RAW files are read in a process without access to anything ([ADR-0011](../../../../docs/architecture/adrs/ADR-0011-isolated-decoding.md)). It cannot look up a profile, so it gets the values. The chart is searched outside of it, in the pixels it returns.
- **Previews in the browser:** the browser does not develop RAW files. Previews with a calibration come from the server, as those with a profile do today. `quickfix-renderer` stays as it is.
- **Two repositories:** the crate is released first, then Arciva takes its new tag. The release of Chroma Lab only watches `quickfix-renderer` today and has to include the new crate.

## What the user sees

**Calibrate a camera**, in the open photo of the chart:

1. **Profile → Color chart.** A frame lies on the chart, with 24 marks. The corners can be dragged, on a phone with a magnifier.
2. Each patch is shown in two halves, as measured and as it should be, with the difference. Below is one sentence: "Good: 1.6 on average, blue is furthest off with 3.9".
3. **Save calibration:** name, light (suggested), camera (known). With a second light: "Add to X-T5".
4. **Apply to:** this photo, the selection, all photos of this camera in the project. Separately: **Take white balance from the chart**.

**Profile a film**, on the page **Color profiles**: choose film and light, assign the pairs (suggested by order and brightness), check the charts, compare the result with a photo of one's own, save.

## Files for other programs

- **`.cube`:** a table needs a fixed input, but RAW photos have none. There will be two kinds, named clearly: for linear or logarithmic colors, which is exact, and for finished sRGB pictures, which is an approximation. Calibrations are not offered as a table.
- **`.dcp`:** for Lightroom, Camera Raw and RawTherapee. Simple for a calibration, with one or two lights. A film look needs a table in the profile and comes later.
- **ICC** for Capture One: only if somebody asks.
- **Reading** `.cube` files of others is a function of its own. The renderer can do it already, the edits cannot store it yet.

## Order

| Step | Result | Risk |
| --- | --- | --- |
| 1. Calibration | Find, check, calibrate, white balance | Low. Built and tested with drawn charts first |
| Real photos | Chart in sun, shade and halogen light, one roll with five exposures | Shows if the simulations hold. They do not exist yet and will take a while |
| 2. Film profiles | Guided tool, profiles by light | Medium: development and scan are not in our hands. Waits for the real photos |
| 3. Files | `.cube` and `.dcp` | Low |

Limits, as a proposal: with the real photos, the calibrated chart is below 2.5 on average in each light, and a film profile halves the difference to the scan in photos that were not used for it.

## Decided

| Question | Decision, 24 December 2026 |
| --- | --- |
| Where is it calculated? | In Rust, in Chroma Lab |
| OpenCV, or an own detector in Rust? | An own one, measured against OpenCV. OpenCV is allowed as the way back |
| Apply calibrations automatically? | No. A calibration or profile only counts for photos to which the user applies it |
| Wait for real photos? | Not with the calibration. Film profiles wait for them |

## Open decisions

| Question | Recommendation |
| --- | --- |
| Should the numbers follow the corners in the browser? | First over the server, WebAssembly only if that is too slow |
| Which charts? | ColorChecker Classic and Passport. SpyderCheckr next, if its values may be used. |
| Share profiles between accounts? | Later, as a file |
| Name in the interface | "Color chart". ColorChecker is a brand, and only describes which chart fits. |

## Alternatives

- **Only read DCP files** from other programs. Less work, but needs a second program, and does not help with film.
- **A free 3D table for everything.** Common for video. With 24 colors it guesses what lies between, and it was not better in the measurement.
- **Calculate everything in the browser.** The linear colors of the RAW file are on the server. Only the part around a chart is small enough to send.
- **OpenCV and NumPy in the backend.** Less work at first, but slower, 90 MB more, and not usable in the browser.
- **Search all photos for charts at import.** One second for each photo, for something few photos contain.

## What was not tested

- No RAW photo of a chart and no real film. Colors were simulated, the detector was tested with finished pictures.
- Only one camera with a usual sensor was simulated. The result for a Foveon sensor was clearly worse, and Arciva should say so if the difference stays large.
- Our own detector does not exist yet. That it can be as good as OpenCV is an expectation.
- OpenCV was only started on the Raspberry Pi (ARM64, Python 3.13). As the way back, its package for the Mac and the licence of FFmpeg would have to be checked.

## Sources

- Detection: [chart detector moves into OpenCV](https://github.com/opencv/opencv/pull/26906), [colour-checker-detection](https://pypi.org/project/colour-checker-detection), [package of OpenCV](https://pypi.org/project/opencv-python-headless/)
- Values of the chart: [data sets of colour-science](https://github.com/colour-science/colour/blob/develop/colour/characterisation/datasets/colour_checkers/chromaticity_coordinates.py)
- Calibration: [DCamProf](https://torger.se/anders/dcamprof.html), [how its author makes profiles](https://torger.se/anders/photography/camera-profiling.html), [comparison of methods, Kucuk and others 2023](https://doi.org/10.3390/jimaging9100214), [Calibrite](https://calibrite.com/learning-centre/calibrite-profiler-camera-dng/)
- Film: [spektrafilm](https://github.com/andreavolpato/spektrafilm)
- Test pictures: [Category ColorChecker on Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:ColorChecker)
