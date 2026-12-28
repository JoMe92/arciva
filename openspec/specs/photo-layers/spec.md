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
- **THEN** profile, looks, crop, lookup table, retouch, versions, grain, vignette and geometry cannot be used, and noise reduction is not offered
- **AND** beside a wide photo they stay in their place in gray and say that they are only for the whole photo, while the bar of a phone, which has no room for them, leaves them out

### Requirement: The stack of layers
On a wide screen, the layers SHALL be above the tools and SHALL stay in sight while the tools scroll, so that nobody changes the whole photo by mistake. Each layer SHALL show whether it is visible, a small picture of its mask, its name, and whether it changes anything. Layers SHALL be sorted by dragging, with the arrow keys and in the menu of the layer.

#### Scenario: New layer
- **WHEN** a user adds a layer
- **THEN** it applies nowhere, and the brush is ready
- **AND** a filled layer and an object are offered beside it

#### Scenario: Choosing
- **WHEN** a user clicks on the layer that is already chosen
- **THEN** it stays chosen, and only the row for the photo leads back to the whole photo

#### Scenario: Deleting
- **WHEN** a user deletes a layer or a part of its mask
- **THEN** a message says so and offers to undo it

### Requirement: Masks
A mask SHALL consist of parts that add to, subtract from or intersect with the parts before. A part SHALL be a linear gradient, a radial gradient, brush strokes, a range of brightness, a color or an object found in the photo.

#### Scenario: Mask on the photo
- **WHEN** a user paints or moves a mask
- **THEN** the photo shows where it applies, unless the user has turned this off
- **AND** the user can choose the color, and whether it is always shown, only while the mask is changed, or never

#### Scenario: Tools of the mask
- **WHEN** a layer is chosen
- **THEN** brush, eraser, gradients, brightness, color and object are one press away
- **AND** a tool goes on with the part that it has made before

#### Scenario: Keys
- **WHEN** a layer is chosen while its photo is edited
- **THEN** `B` takes the brush, `E` the eraser, Alt changes between them while it is held, `M` changes how the mask is shown, and `[` and `]` change the size of the brush
- **AND** without a layer, `B` shows the photo without edits and `E` exports

#### Scenario: Opposite mask
- **WHEN** a user inverts a mask of several parts
- **THEN** the layer applies where it did not before, and nowhere else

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

### Requirement: Templates for layers
The server SHALL keep templates for layers with a name, their adjustments, opacity, the way a layer starts, a mask and a brush, in an order the user chooses. They belong to one account and MUST NOT be visible to others. A layer can say from which template it is.

#### Scenario: Painted or found masks
- **WHEN** a template is saved from a layer whose mask has painted parts or found objects
- **THEN** these parts are left out, and gradients, brightness and color are kept

#### Scenario: Name is taken
- **WHEN** a template gets a name that another one of the user has
- **THEN** it is refused, and nothing changes

#### Scenario: Deleted template
- **WHEN** a template is changed or deleted
- **THEN** layers that were made from it stay as they are
