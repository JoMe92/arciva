In Chroma Lab, crate `color-profiles`:
- [x] Find, turn, straighten, measure and judge a chart, compared with OpenCV on the same public pictures
- [x] Calibration for several lights, and the model of a profile moved from Arciva with the same results
- [x] Film profile from pairs of charts with a free exposure for each
- [x] Lookup tables: read `.cube`, `.3dl` and HaldCLUT, write `.cube`; write `.dcp`

In Arciva:
- [x] Bridge in `native/`, and reading a chart in the isolated process for RAW files
- [x] Tables, requests, previews with own values, exports, backups, assistant
- [x] Editor: color chart, calibrations, own films, lookup tables with a strength
- [x] Page "Color profiles" with the film tool
- [x] User guide, API overview, decision record

Open, as the photos do not exist yet:
- [ ] RAW photos of the chart in sun, shade and halogen light, and one film with five exposures
- [ ] Repeat the measurements in design.md with them, and correct the limits
- [ ] Open a `.dcp` and a `.cube` file in another program and compare
