## Why

The layer templates wait for someone to paint or draw. An effect such as an Orton glow should be
visible on the photo in one step, easy to adjust and easy to take away. Someone who only uses
the tools should pay neither for more controls nor for loading a library.

## What changes

- Offer photo effects under New layer → Templates, off by default. Remember the choice of effects
  on this device. Keep the existing templates and their first gesture.
- Add an effect as an ordinary layer with a name and a starting opacity. Let the user adjust it
  straight away, hide it or save a variation with the existing template controls.
- Show the strength and order of ready layers in their small pictures. Load templates on demand
  and spend preview work on the tiles in sight. Keep a late render from replacing a newer choice.

## Impact

Changes photo-layers and the previews of photo-adjustments. Uses the existing layer format,
account templates and renderer for preview and export. No changes to stored photos or the API.
