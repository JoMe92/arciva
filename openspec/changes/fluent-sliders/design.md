## Decisions

**A second, smaller source image in the worker.** It is scaled once when the photo is loaded. Switching between both sizes needs no transfer. The Rust renderer is the same for both.

**960 px on the long edge.** Render time grows with the number of pixels. On a phone and in the detail view, 960 px hardly look different while the photo changes anyway.

**The live slider state decides.** It exists while a slider moves and disappears when the change is taken over, so the full render follows without a timer.

## Risks

- Grain and sharpening depend on the pixel size and look slightly different while dragging.
