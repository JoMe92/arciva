## Why

Editing a photo has grown tool by tool. White and black can be set in three places, a layer needs six levels of menus, the panel jumps when a tool is chosen, and a look is lost as soon as a slider moves. Steps that turn a file into a photo, such as the camera profile and the development of a negative, are mixed with those that change its light.

## What Changes

- **Parts in the order of the work:** Develop, Looks, Light, Color, Crop, Detail, Retouch. Develop has everything that turns the file into a photo. Looks moves to its new place once a look is a step of its own.
- **Develop:** pictures of the camera profiles for RAW. For scans, what is on the film, a development profile, and "Pick black" and "Pick white", always visible. A JPEG gets one sentence.
- **Color:** "Color | Black & White" is the first choice, and only the tools that suit it follow. All four color wheels are visible at once.
- **Layers:** a labelled choice for a new layer, the photo as the foundation, tools with visible words, an area of constant height. Tapping an object adds, tapping its mask takes away.
- **Templates for layers:** Dodge & Burn with its own brush mode, others that come with Arciva, and own ones.
- **Crop:** one button "Auto". Perspective with lines on the photo, by itself or by hand, without empty corners.
- **Grain:** profiles that behave like film, measured against the picture and not against pixels.
- **Looks:** a step of its own with its own strength. Own looks have groups and can be renamed and updated.
- **Waiting:** shown at the place in the photo that is worked on, with what happens, and with "Cancel".
- **Design system:** the rules behind this apply to the whole application.

## Impact

- Changed capabilities: film-studio, camera-profiles, photo-adjustments, photo-crop, photo-layers, photo-retouch
- New table: layer_presets. New column: looks.category
- Needs a version of Chroma Lab after 0.8.0 for perspective, grain and looks
- Edits that are saved already look the same

## Assumptions

The owner has not decided these yet. They follow the recommendation of the review:

1. Develop stays visible for a JPEG.
2. A look is a step of its own with a strength.
3. Grain profiles have neutral names until they are measured on real film.
4. Order and colors come first, then layers. Looks move forward only when they are a step.
