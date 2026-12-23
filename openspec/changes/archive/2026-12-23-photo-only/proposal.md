# The photo on the whole screen

## Why

The walkthrough on phones showed that an open photo never gets the whole screen. In landscape (844×390), the header and the rating bar leave 280 of 390 px, so that a photo taken upright is 210 px wide. In portrait, header, filmstrip, ratings and navigation take 235 of 844 px. The header repeats the name of the project and offers filters, but does not say which photo is shown. In the library, the buttons for the next photo cover the photo on phones held sideways, although swiping does the same.

## What Changes

- A tap on an open photo hides everything else, another tap brings it back. Double tap, pinch and swipe work as before. On computers, the key F and a button beside the zoom do the same.
- This works in projects and in the viewer of the library.
- The header of an open photo says "4 of 23" on phones. Filters are offered where the photos are listed.
- The buttons for the next photo in the library are only shown where there is no swiping.

## Impact

- Specs: `mobile-photo-workflow`
- Code: `DetailView`, `ProjectWorkspace`, `TopBar`, `ZoomControls`, `ZoomablePhoto`, `PhotoViewer`, `useSingleTap` (new)
