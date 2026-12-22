- [x] 1. Keep a smaller source image in the worker and render from it on request
- [x] 2. Use it while a slider moves
- [x] 3. Remove the log output per render
- [x] 4. Use renderer 0.4.1 in the frontend and in the native module
- [x] 5. Measure before and after, repeat the walkthrough

Render time in the browser on the Raspberry Pi, median in ms:

| Effect | Before, 1440 px | After, 1440 px | After, while dragging (960 px) |
| --- | --- | --- | --- |
| Exposure | 94 | 12 | 8 |
| Color | 42 | 12 | 6 |
| Rotate | 235 | 208 | 91 |
| Sharpen | 235 | 89 | 40 |
| Clarity | 103 | 94 | 42 |
| Grain | 67 | 28 | 13 |
| Dehaze | 65 | 53 | 23 |
| Denoise | 271 | 249 | 108 |
