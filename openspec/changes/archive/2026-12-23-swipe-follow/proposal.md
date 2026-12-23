## Why

Walkthrough of all screens at 360×640, 390×844 and 844×390: every menu can be reached, nothing overflows. What feels wrong is the most frequent movement on a phone. During a swipe the photo stands still, and only after lifting the finger another one is there. It cannot be seen in advance which photo comes, whether the swipe is far enough, or that the first or last photo has been reached. A slow swipe over the whole screen does nothing at all in a project, because it takes longer than 0.8 seconds.

## What Changes

- The photo follows the finger, and the next or previous one comes in beside it. After lifting the finger it slides into place, or back if the swipe was too short.
- At the first and last photo, it gives way a little and springs back.
- The same in projects and in the library.

## Impact

- Affected specs: mobile-photo-workflow
- Affected code: new `useSwipeTrack`, detail view, `ZoomablePhoto.tsx`
