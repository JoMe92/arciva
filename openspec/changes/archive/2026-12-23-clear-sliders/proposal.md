## Why

Walkthrough of all screens at 360×640, 390×844 and 844×390: every menu can be reached and nothing overflows. The weak point is the most used tool, the sliders of the editor:

- An unedited photo shows "1.00" for contrast and "+0.00" for highlights, and only contrast does not rest in the middle. It cannot be seen whether something was changed.
- A single value cannot be reset. "Reset exposure" resets all four, and finding the middle again with a finger takes several attempts.
- Screen readers get sliders without names.
- The hue of a color range goes from -30 to 30, but the renderer expects -1 to 1. One step already turns the color by 30 degrees.
- The saturation of a whole photo cannot be changed, only that of each of eight color ranges.

## What Changes

- Every slider with two directions rests in the middle and shows 0 to 100 with a sign. Only values with a real unit keep it (EV, degrees, pixels).
- A changed value is bold and has a reset button. A double click on the slider resets it as well.
- The contrast ends at twice instead of 2.5 times the original, because everything beyond only destroys the photo. Saved values stay.
- The hue goes from -30° to +30° as intended. Saved values beyond the range count as its end.
- New sliders "Vibrance" and "Saturation" in the color tool, calculated in Rust (`quickfix-renderer`, `color.vibrance` and `color.saturation`). The looks "Vivid", "Faded" and "Mono" use them instead of the eight color ranges. Photos to which a look was already applied do not change.

## Impact

- Affected specs: photo-adjustments
- Affected code: `QuickFixSlider.tsx` and the panels that use it, `quickFixState.ts`, `builtInLooks.ts`, `schemas.py`, and chroma-lab
