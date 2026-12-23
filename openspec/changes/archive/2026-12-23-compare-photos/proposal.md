## Why

Walkthrough with two nearly identical photos selected (phone 390×844, desktop 1440×900): they can be rated together or opened one after the other, but never seen at the same time. Which of a series is sharp, or where the eyes are open, has to be kept in mind while switching, and the zoom has to be set again for every photo. This is the main work after a day of taking photos.

## What Changes

- Two to four selected photos can be compared on the whole screen: below each other on an upright phone, beside each other on wide screens.
- Zoom and position are shared. With the real pixels of each photo, the same eye can be checked in all of them.
- Each photo can be rated, picked, rejected and taken out of the comparison there.
- The server keeps up to four full-size photos instead of two, so that moving around stays fast.

## Impact

- Affected specs: mobile-photo-workflow
- Affected code: new `CompareDialog.tsx`, `ZoomablePhoto.tsx`, toolbars and shortcuts of the workspace, `full_photo.py`
