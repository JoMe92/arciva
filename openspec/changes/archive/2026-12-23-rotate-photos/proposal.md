## Why

Walkthrough on a phone (360×640, 390×844, 844×390): all menus are reachable, but several photos lie on their side, and nothing turns them. Photos lose the note about their orientation when a messenger or another program removes the camera data. The crop tool only turns by up to 45 degrees, and only one photo at a time.

## What Changes

- Turn photos by 90 degrees to the left or right: the open one next to the crop, or a selection from the menu or with a key.
- A photo is turned as a whole, so all projects and the library show it upright. The original file stays as it is.
- Crop, perspective and flips of a photo turn with it, in all projects.
- Previews are made from the original in Rust, so turning often costs no quality. Exports are turned as well.

## Impact

- Affected specs: photo-rotation (new)
- Affected code: native module, derivatives, photo lists, export, project workspace
