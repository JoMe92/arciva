## Why

A Playwright walkthrough at five viewport sizes showed that Arciva is hard to use on a phone and broken between phone and desktop: menus open off-screen, header controls overlap, and photo editing cannot be reached at all.

## What Changes

- Use one layout decision for the whole app. Phones in both orientations and portrait tablets get the compact layout instead of a squeezed desktop layout.
- Rework the compact workspace: tap opens a photo, an explicit select mode handles batches, and Edit (Quick Fix) becomes a bottom navigation entry with the photo visible above the controls.
- Move secondary header actions into an overflow menu so nothing overlaps at any width.
- Present dialogs as bottom sheets on compact screens and keep anchored popovers inside the viewport.
- Give the Image Hub a single-column compact layout and link it from the phone start page.
- Raise primary touch targets to at least 44 px and respect device safe areas.
- Show real photos on project cards when no preview was chosen.

## Capabilities

### New Capabilities
- `adaptive-layout`: which layout is used at which size, and the guarantees each one gives.
- `mobile-photo-workflow`: browsing, rating, selecting and editing photos by touch.
- `overlay-presentation`: how menus, dialogs and popovers are placed.

### Modified Capabilities

None. This is the first change tracked with OpenSpec.

## Impact

- Frontend: workspace shell, top bar, grid and detail views, inspector, project index, Image Hub, shared dialogs.
- Backend: preview fallback in the project list. No API shape change.
- No data migration.
