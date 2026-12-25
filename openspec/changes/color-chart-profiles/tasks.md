Each step can be released on its own.

## 0. Decide and measure
Only 0.1, 0.5 and 0.6 come before the rest of step 1. The photos (0.2 to 0.4) do not exist yet, and have to come before step 2.

- [ ] 0.1 Answer the open decisions in design.md. Rust in Chroma Lab, an own detector and applying only by hand are decided.
- [ ] 0.2 RAW photos of the chart in sun, shade and halogen light, outside of the repository
- [ ] 0.3 One film with five exposures of the chart, digital photos beside it, and some usual scenes with both cameras
- [ ] 0.4 Repeat the measurements with them, fix the limits, and correct design.md
- [ ] 0.5 Detector in Rust, compared with OpenCV on the same drawn scenes and public pictures: hits, wrong hits, time
- [ ] 0.6 Decision record for own profiles that never change

## 1. Calibrate a camera

In Chroma Lab:
- [ ] 1.1 Crate `color-profiles`, part of tests and release
- [ ] 1.2 `reference` and `chart`: values, find, turn, straighten, measure, judge, with drawn charts as tests
- [ ] 1.3 `calibrate`, and `profile` moved from Arciva with the same results
- [ ] 1.4 Benchmark for the goals in design.md

In Arciva:
- [ ] 1.5 Use the crate in `native/`, with own values, calibration and white balance
- [ ] 1.6 Tables, for PostgreSQL and SQLite, and deleting with the account
- [ ] 1.7 Requests, and `calibration` and `white` in previews, magnified view, export and backup
- [ ] 1.8 Look "Faithful"
- [ ] 1.9 Interface: frame, corners, patches, saving, applying to many photos
- [ ] 1.10 User guide, with drawn charts in the pictures

## 2. Profile a film
- [ ] 2.1 `fit` in the crate, with the results of `tools/camera_profiles/fit.py` as tests
- [ ] 2.2 Fit with pairs of charts and a free exposure for each
- [ ] 2.3 Same development for all scans of a series
- [ ] 2.4 Guided tool that can be continued later
- [ ] 2.5 Own profiles in the "Profile" tool, grouped by film and light
- [ ] 2.6 User guide

## 3. Files for other programs
- [ ] 3.1 `.cube` for linear or logarithmic colors, and for sRGB
- [ ] 3.2 `.dcp` for calibrations with one or two lights
- [ ] 3.3 Compare the results in another program

## 4. Checks for each step
- [ ] 4.1 Tests with a second account for every query and every stored preview
- [ ] 4.2 Preview, magnified view and export show the same colors
- [ ] 4.3 Phone and desktop
- [ ] 4.4 Developing is as fast as before
