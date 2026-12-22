# photo-adjustments Specification

## Purpose
Feedback while a photo is adjusted, so that it follows the controls without a noticeable delay.

## Requirements

### Requirement: Immediate feedback
While a slider moves, the photo SHALL follow with a smaller render. The full render SHALL replace it when the slider rests or is released.

#### Scenario: Drag a slider
- **WHEN** a user drags a slider of a large photo
- **THEN** the photo is rendered with at most 960 px on the long edge

#### Scenario: Release
- **WHEN** the user releases the slider
- **THEN** the photo is shown in full preview size at the same position and size

### Requirement: Compare with the original
While a user holds the compare button on an edited photo or the key B, the photo SHALL be shown without its edits but with its crop and geometry. Releasing SHALL show the edits again. Nothing is saved.

#### Scenario: Hold on a phone
- **WHEN** a user holds the compare button of a photo with raised exposure
- **THEN** the photo is shown with its original exposure and marked as "Original" until the finger is lifted

#### Scenario: No edits
- **WHEN** a photo has no edits other than crop and geometry
- **THEN** the button is not shown

### Requirement: Transfer edits
A user SHALL be able to copy the edits of a photo and paste them to all selected photos in one step that can be undone. Crop and geometry of the target photos MUST NOT change.

#### Scenario: Paste to a selection
- **WHEN** a user copies the edits of one photo, selects three others and chooses "Paste edits"
- **THEN** the three photos have the same exposure, color and effects, and keep their own crop

#### Scenario: Undo
- **WHEN** the user then undoes the last step
- **THEN** all three photos have their earlier edits again

#### Scenario: Undo in the grid of a phone
- **WHEN** a user has pasted edits in the grid of a phone and opens the menu
- **THEN** "Undo last edit" is offered there

### Requirement: Looks
A user SHALL be able to save the edits of a photo as a named look, apply it to photos of any project and delete it. Looks belong to the user and MUST NOT be visible to others. Crop and geometry are not part of a look. Built-in looks SHALL be offered as well and cannot be deleted.

#### Scenario: Save
- **WHEN** a user saves the edits of a cropped photo as "Evening"
- **THEN** "Evening" is offered for the photos of all projects of this user, and does not contain the crop

#### Scenario: Same name
- **WHEN** a user saves a look under a name that one of their looks has
- **THEN** that look is replaced

#### Scenario: Apply
- **WHEN** a user taps a look
- **THEN** the photo has exactly the edits of the look, keeps its own crop and geometry, and one undo brings the earlier edits back

#### Scenario: Apply to a selection
- **WHEN** several photos are selected, "Batch" is on and a look is tapped
- **THEN** all selected photos have the look, and one undo takes it back for all of them

#### Scenario: Nothing to save
- **WHEN** the photo has no edits other than crop and geometry
- **THEN** saving is not offered
