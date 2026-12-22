## Why

A walkthrough of every page at 390×844, 844×390 and 820×1180 showed that three pages waste the little space of a phone:

- Start page: one project fills half of the screen, and a project without photos even more. The card is opened by a tap and has an "Open project" button as well. A user with ten projects scrolls through five screens.
- Library in landscape: source and search take two rows. One row of photos remains.
- Login in landscape: "Log in" and "Create one" are below the visible area.

## What Changes

- On compact screens projects are tiles of equal height, at least two per row. The whole tile opens the project. Its text shows the number of photos.
- The library puts source, search and filters in one row from 640 px width.
- On low screens the login shows both fields next to each other, so everything fits.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `adaptive-layout`: project tiles, library controls and login on compact screens.

## Impact

Frontend only. The `feed` variant of `ProjectCard` is replaced by `ProjectTile`.
