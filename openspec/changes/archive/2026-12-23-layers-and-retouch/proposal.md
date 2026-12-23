## Why

All edits change the whole photo. Often only a part of it needs a change: a sky that is too bright, a face in the shadow, a spot on the sensor or a person in the background. Until now such photos have to leave Arciva.

## What Changes

- A photo can have up to 16 layers. Each one has a name, an opacity, adjustments of its own and a mask that says where they apply.
- A mask consists of parts that add, subtract or intersect: linear and radial gradients, brush strokes, brightness, color, and objects that are found by a click.
- Repairs change the photo before all other edits: copy from another place (clone), copy and fit to the surroundings (heal), and remove an object with a model that fills the gap.
- The device computes. Models run in the browser, and on the server only if the device cannot. What they find is stored as an image with the edits, so that exports need no model and always look the same.
- Layers and repairs are saved, undone, turned and exported with the other edits. Looks and copied edits take along only what suits other photos.

## Impact

- Affected specs: photo-layers, photo-retouch
- Affected code: renderer (`arciva-chroma-lab` 0.6), native module, asset routes, worker, exports, editor
- New folder `edits` in the media folder. It cannot be created again, so it belongs into backups.
