## Why

Walkthrough of the library with a 24 megapixel photo (phone 390×844 and 844×390, desktop 1440×900): in the detail view of a project a photo can be magnified down to its real pixels. In the library, where all photos are, a double tap, the mouse wheel and the "+" key do nothing. A pinch enlarges the whole page with its buttons, and only the preview with 2048 pixels. A photo in landscape format fills less than a third of an upright phone, so it is hard to judge.

## What Changes

- The viewer of the library zooms like the detail view: pinch, double tap or double click, mouse wheel, and buttons with an overview on large screens. The keys "+", "-" and "0" work as well.
- Magnified photos show the real pixels of the original (`POST /v1/assets/{id}/region`).
- Swiping changes the photo only while it is not magnified.

## Impact

- Affected specs: photo-library
- Affected code: `PhotoViewer.tsx`, new `ZoomablePhoto.tsx`; `useSharpPart` moves to the shared hooks
