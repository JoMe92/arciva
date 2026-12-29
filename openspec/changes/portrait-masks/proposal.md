# Portrait masks

## Why

A click can select an object. Retouching eyes, skin or lips separately still requires
painting and switching back and forth for each area.

## What changes

- Add Portrait to New layer for photos with a server preview. Find faces on demand,
  let the photographer choose a person, preview the available areas and add a
  separate named, neutral layer for each chosen area in one undoable edit.
- Use the existing face detector without identifying anyone. Parse each portrait
  locally on the Arciva server. Discard suggestions when dismissed. Store only
  confirmed masks through the existing edit image API.
- Leave the brush, object selection, history, layer limit and export format in place.
