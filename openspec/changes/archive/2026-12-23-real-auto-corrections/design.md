## Context
The web app holds the newest edits, saves them after a short while, and keeps the steps for undo. The old endpoint changed the saved edits behind its back, so waiting changes could overwrite the correction.

## Decisions
- The server only suggests values. The app applies them like a movement of the sliders, so saving, undo and turning work as for all edits. Alternative: keep changing on the server; this needs a second undo path.
- The preview with 1024 pixels is analysed, at 768 pixels: about 45 ms per photo on a Raspberry Pi 5. Three photos at a time leave a core for the app.
- Exposure: the median moves only if it lies outside 35–65 %, and only a part of the way, so night stays night. Photos without anything bright get more light. Contrast grows only for flat photos.
- White balance: the average of areas that are nearly gray, corrected by 60 %, since evening light is meant to be warm. Without such areas nothing is suggested.
- Straightening: edges are projected for angles up to 10°. Unclear results, and those at the end of the range, are dropped.

## Risks
- Slanted lines, such as a road seen from the side, may be taken for tilted ones. The message offers undo.
