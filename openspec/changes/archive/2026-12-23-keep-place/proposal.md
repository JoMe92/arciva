## Why

Walkthrough on a phone (390×844 and 844×390) with a library and a project of 5,000 photos:

- Turning the phone loses the place. The library jumps from September 2024 to its very end, the project from 40 % to 80 % of its photos. Turning back does not repair it in the library.
- The same happens when the size of the thumbnails or the kind of list changes, because the list keeps its distance in pixels while its rows change.
- After looking through 30 photos, the grid shows the photo at which this started, not the last one.
- Going to a project from the library and back starts the library at the top again, without its search and filters.
- The number of columns on a phone is fixed: too small to compare photos, too large to skim thousands of them. A pinch, which phones use for this, magnifies the whole page instead.

## What Changes

- Grids remember the photo at the top instead of a distance, and keep it there whenever their layout changes.
- Leaving an open photo shows this photo in the grid.
- Library and project return to the place, search and filters that they were left with.
- On phones, a pinch changes the number of columns, and the settings offer three sizes.

## Impact

- Affected specs: photo-grid (new)
- Affected code: grids of library, trash and project, appearance settings
