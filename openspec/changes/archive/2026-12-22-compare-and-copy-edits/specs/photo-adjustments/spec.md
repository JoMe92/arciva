## ADDED Requirements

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
