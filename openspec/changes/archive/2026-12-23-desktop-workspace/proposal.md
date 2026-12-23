# Desktop workspace

## Why

A walkthrough at 1440×900 showed that the photo gets less than half of the width of an open project. Both side panels are floating cards with cards in them, so up to 80 px of each panel are gaps, borders and shadows. A second, smaller picture of the same photo takes the top of the right panel; it shows the colours before the adjustments and pushes the details down. Stars, pick, reject and colour labels are missing on wide screens: they only work with keys that nothing points to. The header names the app twice.

## What Changes

- The side panels fill their columns and separate their sections with lines. They are narrower by default.
- The second picture is gone from the panel. The zoom controls are on the photo. While zoomed in, a small overview on the photo shows the visible part, with the adjustments, and moves it.
- The bar with stars, pick, reject and colour label is below the photo and the grid on wide screens too.
- The tiles of the grid on wide screens show the name, rating, colour label and pick in one line instead of eight controls each and the word "Pending", so more photos fit.
- The header of the app shows the name once, without the slogan.

## Impact

- Specs: `adaptive-layout`
- Code: `InspectorPanel`, `Sidebar`, new `PanelSection` and `ZoomControls`, `DetailView`, `ProjectWorkspace`, `StoneTrailLogo`
