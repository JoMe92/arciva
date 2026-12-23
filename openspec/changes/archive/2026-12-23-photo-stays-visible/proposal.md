# The photo stays visible

## Why
A walkthrough at 390×844 and 844×390 showed that "Info" on a phone lists dates and file sizes without saying which photo they belong to. To see the data of the next photo, a user has to leave the panel, swipe, and open it again. In "Edit" and "Info", the header offers the filters of the photo list instead of the position of the photo. An empty archive offers filters too, although there is nothing to filter.

Measured in the same round: while a slider moves, the app needs about 9 ms and the renderer in Rust 6 ms for each picture, so editing needs no change.

## What Changes
- "Info" on compact screens shows the photo as "Edit" does. Swiping goes to the next photo, and changing between both panels leaves the photo where it is.
- "Edit" and "Info" name the position of the photo in the header instead of offering filters.
- No filters for an empty archive.
