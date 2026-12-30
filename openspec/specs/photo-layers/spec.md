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
- **AND** parts of the tools without anything for a layer are not offered then
- **AND** beside a wide photo, single tools of the other parts stay in their place in gray and say that they are only for the whole photo, while the bar of a phone, which has no room for them, leaves them out

### Requirement: The stack of layers
On a wide screen, the layers SHALL be above the tools and SHALL stay in sight while the tools scroll, so that nobody changes the whole photo by mistake. Each layer SHALL show whether it is visible, a small picture of its mask, its name, and whether it changes anything. Below all layers SHALL be the photo itself, with a picture in color, how it was developed and how many tools have changed it, and without a way to move, hide or delete it. Layers SHALL be sorted by dragging, with the arrow keys and in the menu of the layer.

#### Scenario: New layer
- **WHEN** a user adds a layer
- **THEN** the editor asks what to edit and offers object, background, brush, gradient, circle, brightness, color and the whole photo, each with a short explanation
- **AND** the tool for the answer is ready, and the photo says what to do until that has been done once

#### Scenario: Nothing moves
- **WHEN** a user chooses another layer, the photo, another tool or another mask
- **THEN** the list, the tools of the mask and everything below them stay in their place
- **AND** what a tool can beyond three controls is offered under "More"
- **AND** the list is as high as its layers, up to two, or three to four if the window is high enough, so only a new or a deleted layer can move what is below

#### Scenario: No layer yet
- **WHEN** a photo has no layer
- **THEN** the list says that a layer changes only a part of the photo, and needs no room for rows that do not exist

#### Scenario: Hidden layer
- **WHEN** the chosen layer is hidden, also while the user paints on it
- **THEN** the photo says so and offers to show it

#### Scenario: Copy of a layer
- **WHEN** a user duplicates "Brush 2"
- **THEN** the copy gets the next free number, such as "Brush 3"

#### Scenario: Room for the sliders
- **WHEN** a layer is chosen
- **THEN** its mask is a part of the tools, before light, color and detail, and the user changes between them with one press, while beside a wide photo the list stays in sight
- **AND** at 1440 × 900 at least 45 % of the panel for editing is left to the chosen part
- **AND** taking a tool for the mask, also with a key, shows the part for the mask, and a brush stays ready while the sliders of the layer are used

#### Scenario: Phone
- **WHEN** a user chooses a layer on a phone, which has no room for all of it
- **THEN** its mask opens as the part "Mask", which is the first one with the same tools as on a wide screen, and the last part "Layers" has the list
- **AND** a layer for the whole photo opens its sliders instead, as it has no mask to change
- **AND** both parts are in sight without scrolling

#### Scenario: Waiting for the tap on an object
- **WHEN** a new layer needs a tap on an object
- **THEN** only the photo says so, and the panel offers to cancel

#### Scenario: An object is searched
- **WHEN** a new layer waits for the object to be found
- **THEN** only the photo says so, with the time and a way to cancel
- **AND** the panel already shows the tools for the mask, which cannot be used until then

#### Scenario: Choosing
- **WHEN** a user clicks on the layer that is already chosen
- **THEN** it stays chosen, and only the row for the photo leads back to the whole photo

#### Scenario: Reset the values of one layer
- **WHEN** a user presses the reset beside the name of a layer with changed values
- **THEN** its active adjustments return to their defaults and its opacity to 100 %, in one undoable step
- **AND** its mask, visibility, name, position, colour mode and values set aside for the other mode stay
- **AND** other layers and the adjustments of the whole photo stay as they are
- **AND** with "Edit all" on, only copies of the same layer on the other photos are reset, without adding or replacing layers

#### Scenario: Deleting
- **WHEN** a user deletes a layer or a part of its mask
- **THEN** a message says so and offers to undo it

### Requirement: Masks
A mask SHALL consist of parts that add to, subtract from or intersect with the parts before. A part SHALL be a linear gradient, a radial gradient (called circle), brush strokes, a range of brightness, a color or an object found in the photo.

#### Scenario: Mask on the photo
- **WHEN** a user paints or moves a mask
- **THEN** the photo shows where it applies, unless the user has turned this off
- **AND** the user can choose the color, and whether it is always shown, only while the mask is changed, or never

#### Scenario: Tools of the mask
- **WHEN** a layer is chosen
- **THEN** brush, object, gradient, circle, brightness and color are one press away, with their names always in sight
- **AND** the user chooses whether they add to the mask or take away from it
- **AND** a tool goes on with the part that it has made before

#### Scenario: A tool is only tried
- **WHEN** a user chooses a tool and ends it without moving, setting, tapping or painting anything
- **THEN** the mask is the same as before, and nothing is saved

#### Scenario: Paint and take away in turn
- **WHEN** a user changes between "Add" and "Remove" and paints after each change
- **THEN** each stroke does what is chosen, with the same result as painting on what is there
- **AND** the mask gets at most two further parts for that, however often it changes
- **AND** masks that were saved before look the same

#### Scenario: No room
- **WHEN** the mask has no room for a stroke
- **THEN** the photo says so and nothing is painted

#### Scenario: Strength
- **WHEN** the brush is chosen
- **THEN** its size, soft edge and strength stand together, apart from the opacity of the layer
- **AND** the photo shows the brush while they change

#### Scenario: Last part deleted
- **WHEN** a user deletes the only part of a mask
- **THEN** the layer applies nowhere, and does not suddenly change the whole photo

#### Scenario: Show the mask
- **WHEN** a user presses "Show mask"
- **THEN** the photo shows or hides at once where the layer applies

#### Scenario: Keys
- **WHEN** a layer is chosen while its photo is edited
- **THEN** `B` takes the brush, `E` lets the brush take away, Alt changes between both while it is held, `M` shows or hides the mask, `O` changes between lightening and darkening on a layer of Dodge & Burn, and `[` and `]` change the size of the brush
- **AND** without a layer, `B` shows the photo without edits and `E` exports

#### Scenario: Brush size on a keyboard with AltGr
- **WHEN** a mask or repair brush is active and the user types `[` or `]` with AltGr, including when the browser reports Ctrl + Alt
- **THEN** the brush size changes, the panel stays in place and the chosen painting mode stays active
- **AND** Alt with a bracket still hides or shows the left panel when AltGr is absent

#### Scenario: Set the soft edge on the photo
- **WHEN** the brush of a mask is active for adding or removing, even while another part of the layer is open
- **THEN** `,` makes the edge harder and `.` makes it softer by five points on the scale from 0 to 100
- **AND** the photo shows the brush, the open part and focus stay where they are, and only future strokes use the new edge
- **AND** these keys do nothing to the brush while the user types or a menu or dialog is open

#### Scenario: Opposite mask
- **WHEN** a user inverts a mask of several parts
- **THEN** the layer applies where it did not before, and nowhere else

#### Scenario: Framing changes
- **WHEN** the photo is turned, cropped or straightened afterwards
- **THEN** the mask stays on the same content

#### Scenario: Tool with the keyboard
- **WHEN** a tool that is set on the photo is chosen with the keyboard
- **THEN** the focus goes to the photo or to the first handle there, and back to the tool when it ends
- **AND** after a click or a tap the focus stays where it is

### Requirement: Objects by a click
The editor SHALL find the object at a clicked place and use it as a mask. The model SHALL run on the device, and on the server if the device cannot.

#### Scenario: Correct the object
- **WHEN** a user clicks beside the chosen object
- **THEN** what is found there is added, and nothing is taken away
- **AND** a click on the object takes away what is found there, and adds nothing
- **AND** for a mask of several areas, a click takes away what the layer covers at this place, and adds what it does not cover
- **AND** "Add" and "Remove" are not offered meanwhile, and the marks on the photo say what the layer covers more or less since then

#### Scenario: Keyboard
- **WHEN** the photo waits for a place and has the focus of the keyboard
- **THEN** the arrow keys move a cross on it, and Enter chooses the place

#### Scenario: Wrong size
- **WHEN** the last click has found too little or too much
- **THEN** the user can choose "Only this part" or "The whole object"

#### Scenario: Background
- **WHEN** a user chooses the background for a new layer and clicks on an object
- **THEN** the layer applies everywhere but on the object

#### Scenario: Object from before
- **WHEN** a user opens a photo whose mask was stored earlier
- **THEN** the photo looks the same, and further clicks go on with the stored mask

#### Scenario: Export
- **WHEN** a photo with such a mask is exported
- **THEN** the stored mask is used, and no model runs

### Requirement: Portrait masks
For photos on the server, **New layer** SHALL offer **Portrait** alongside Tools and Templates. Only opening Portrait SHALL start the search. It SHALL use the preview of the current user's photo on the Arciva server, without identification, library indexing or sending photos to another service.

#### Scenario: Choose a person and areas
- **WHEN** the server finds faces
- **THEN** the photographer can choose among up to six of the largest faces from left to right, see the areas on the photo and inspect the face up close
- **AND** they can select the available facial skin, eyes, eyebrows, lips, hair and clothing of one person, up to the remaining layer limit
- **AND** changing the person clears the selection

#### Scenario: Keep a selection
- **WHEN** the photographer confirms the selection
- **THEN** each chosen area becomes a named layer with a neutral look and an editable image mask in the upright photo
- **AND** the top layer is selected, all new layers can be undone in one step and export uses their saved masks
- **AND** adding or editing a portrait layer leaves the layers of other selected photos unchanged, even with Edit all

#### Scenario: No change
- **WHEN** the dialog is dismissed, the photo changes or an upload fails
- **THEN** no partial selection is added to the photo or to another photo
- **AND** the search alone saves no mask

#### Scenario: No result
- **WHEN** a photo has no detected face or a model cannot be loaded
- **THEN** the editor explains the empty result or offers a retry and the manual tools remain available

### Requirement: Layers are edits
Layers SHALL be saved, undone, reset, turned and exported like the other edits.

#### Scenario: Copy to other photos
- **WHEN** edits are copied, or saved as a look
- **THEN** layers with gradients, brightness and color are taken along, and layers that were painted or found in the photo are not
- **AND** copying says how many were left out, and with nothing else to copy that painted layers cannot be copied

#### Scenario: Page from before an update
- **WHEN** a page that does not know layers saves other adjustments
- **THEN** the layers of the photo stay

#### Scenario: Stored image is missing
- **WHEN** the image of a mask cannot be found
- **THEN** saving and exporting say so instead of leaving the mask out

### Requirement: Ready layers
Where a new layer begins, the editor SHALL also offer templates, in sight at once on every screen: Dodge & Burn, darken the sky, brighten a face, softer skin, clearer eyes, bring back highlights and mute the background, and before them the templates of the user. A template SHALL make named layers with one press, and one line SHALL say what to do next. The built-in templates for local adjustments MUST NOT change the photo before the user has painted, drawn or tapped something, and their values SHALL be so weak that the photo does not show that a template was used. What they made SHALL be ordinary layers, which preview, zoom and export show alike.

#### Scenario: Dodge & Burn
- **WHEN** a user chooses Dodge & Burn
- **THEN** there is one layer that lightens and one that darkens, and a soft and weak brush is ready, with which every stroke adds a little
- **AND** one press or `O` changes between both, and they can be limited to shadows, midtones or highlights without losing what was painted
- **AND** the color of the mask is not shown until the user asks for it
- **AND** choosing one of the two again turns the brush on
- **AND** the strength of the brush stands directly below "Lighten" and "Darken", at the same place on a phone and beside a photo

#### Scenario: Dodge & Burn again
- **WHEN** the photo has both layers already
- **THEN** choosing it goes on with them, and one of them that was deleted comes back once it is needed

#### Scenario: Gradient or circle
- **WHEN** a template needs a gradient or a circle
- **THEN** one movement over the photo draws it, a tap or the Enter key puts one of the usual size there

#### Scenario: Brush of a template
- **WHEN** a user changes size, edge or strength of the brush on a layer from a template
- **THEN** this device keeps it for this template, and the brush of other layers stays as it was
- **AND** a reset leads back to what the template begins with, which does not count as changed

#### Scenario: Strength for taking away
- **WHEN** a user changes to "Remove"
- **THEN** the brush has a strength of its own, at first the full one, which is remembered apart from the one for painting

#### Scenario: Bright sky
- **WHEN** somebody paints with "Bring back highlights" over a bright sky
- **THEN** the sky stays bright, and the differences in it stay visible

#### Scenario: Pen
- **WHEN** a user paints a mask with a pen that tells its pressure
- **THEN** a stroke is as strong as its hardest press, and a normal press has the full strength of the brush

#### Scenario: Save a template
- **WHEN** a user saves a layer, or all layers of the photo together, as a template
- **THEN** the editor says before that painted parts and found objects belong to the photo and are not saved
- **AND** a name that is taken, or too many templates, are answered in words, and nothing that was typed is lost

#### Scenario: Order of own templates
- **WHEN** a user renames, moves or deletes an own template
- **THEN** this happens in the list where layers begin, and deleting asks before
- **AND** with a name that is taken, the field stays open with what was typed and says why, until something is changed

### Requirement: Optional photo effects
Under New layer → Templates, the editor SHALL offer photo effects for the whole photo, off by default. This device SHALL remember whether to offer them and which of them to show. The effects SHALL work on a phone photo without a connection.

#### Scenario: Choose the library
- **WHEN** a user turns the library on
- **THEN** it offers Orton glow, Golden hour, Matte film and Bleach bypass
- **AND** turning the library or any of its entries off changes no layer or personal template

#### Scenario: Use a photo effect
- **WHEN** a user chooses an effect
- **THEN** one named layer is added above the other layers, with an editable starting opacity and no mask
- **AND** Light opens with the opacity of this layer, also for a personal template that ends in a whole-photo layer
- **AND** the eye switches the effect off and on, its menu can save a variation as a personal template, and one undo takes back the addition

#### Scenario: Orton glow
- **WHEN** a user applies Orton glow
- **THEN** the sharp photo shows through a bright blurred layer at 30 % opacity, and preview and export agree

#### Scenario: Small pictures
- **WHEN** a template has several ready layers
- **THEN** its small picture uses their masks, order and opacity over the portable edits of the photo
- **AND** the editor waits until New layer opens to load the user's templates and reuses a fresh list
- **AND** moving a layer in the stack does not calculate its mask again

### Requirement: Templates for layers
The server SHALL keep templates for layers with a name, their adjustments, opacity, the way a layer starts, a mask and a brush, or several such layers together, in an order the user chooses. They belong to one account and MUST NOT be visible to others. A layer can say from which template it is.

#### Scenario: Painted or found masks
- **WHEN** a template is saved from a layer whose mask has painted parts or found objects
- **THEN** these parts are left out, and gradients, brightness and color are kept

#### Scenario: Name is taken
- **WHEN** a template gets a name that another one of the user has, also if only capital letters differ
- **THEN** it is refused, and nothing changes

#### Scenario: Deleted template
- **WHEN** a template is changed or deleted
- **THEN** layers that were made from it stay as they are
