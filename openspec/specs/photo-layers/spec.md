# photo-layers Specification

## Purpose
Change only a part of a photo, with adjustments that apply where a mask covers it.

## Requirements

### Requirement: Layers
The editor SHALL let users add up to 16 layers to a photo, name, reorder, hide and delete them, and set their opacity. The adjustments of a layer SHALL apply only where its mask covers the photo.

#### Scenario: Adjust a part
- **WHEN** a user chooses a layer and moves a slider
- **THEN** only the masked part of the photo changes, by as much as mask and opacity say

#### Scenario: Whole photo
- **WHEN** a layer has no mask
- **THEN** it changes the whole photo

#### Scenario: What is not local
- **WHEN** a layer is chosen
- **THEN** profile, crop, geometry, noise reduction, grain and vignette are not offered for it

### Requirement: Masks
A mask SHALL consist of parts that add to, subtract from or intersect with the parts before. A part SHALL be a linear gradient, a radial gradient, brush strokes, a range of brightness, a color or an object found in the photo.

#### Scenario: Mask on the photo
- **WHEN** a user paints or moves a mask
- **THEN** the photo shows where it applies

#### Scenario: Framing changes
- **WHEN** the photo is turned, cropped or straightened afterwards
- **THEN** the mask stays on the same content

### Requirement: Objects by a click
The editor SHALL find the object at a clicked place and use it as a mask. The model SHALL run on the device, and on the server if the device cannot.

#### Scenario: Wrong size
- **WHEN** the found object is too small or too large
- **THEN** the user can choose another size, or add and exclude places by further clicks

#### Scenario: Export
- **WHEN** a photo with such a mask is exported
- **THEN** the stored mask is used, and no model runs

### Requirement: Layers are edits
Layers SHALL be saved, undone, reset, turned and exported like the other edits.

#### Scenario: Copy to other photos
- **WHEN** edits are copied, or saved as a look
- **THEN** layers with gradients, brightness and color are taken along, and layers that were painted or found in the photo are not

#### Scenario: Page from before an update
- **WHEN** a page that does not know layers saves other adjustments
- **THEN** the layers of the photo stay

#### Scenario: Stored image is missing
- **WHEN** the image of a mask cannot be found
- **THEN** saving and exporting say so instead of leaving the mask out
