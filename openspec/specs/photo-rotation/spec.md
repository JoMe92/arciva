# photo-rotation Specification

## Purpose
Show every photo upright, also when its file lost the note about its orientation, without changing the file.

## Requirements

### Requirement: Turn photos
A user SHALL be able to turn one or many photos of a project by 90 degrees to either side, and to undo it.

#### Scenario: Open photo
- **WHEN** a user turns the open photo to the right
- **THEN** it is shown upright without loading the page again

#### Scenario: Selection
- **WHEN** a user turns a selection of photos
- **THEN** all of them are turned, and a message names their number and offers to undo it

#### Scenario: Turn while editing in a project
- **WHEN** the Edit panel is visible and the user turns with its buttons, `R` or `Shift + R`
- **THEN** the turn follows "Edit all" as specified in `photo-adjustments`, including the open photo even when it is outside the selection
- **AND** turning from the selection menu still applies only to the selection

#### Scenario: Pair of RAW and JPEG
- **WHEN** a user turns a stacked pair
- **THEN** both files are turned

#### Scenario: Photo cannot be turned
- **WHEN** the file of a photo is missing
- **THEN** the other photos are turned, and a message says how many were not

### Requirement: Turned everywhere
A turned photo SHALL be upright in all projects, in the library, in previews of projects and in exports. The original file SHALL NOT change.

#### Scenario: Another project
- **WHEN** a photo is part of two projects and is turned in one of them
- **THEN** the other project shows it upright as well

#### Scenario: Export
- **WHEN** a turned photo is exported in its original size
- **THEN** the exported file is upright

#### Scenario: Often turned
- **WHEN** a photo is turned four times
- **THEN** it is shown with the same files as before

### Requirement: Edits turn with the photo
Crop, perspective and flips SHALL keep showing the same part of the photo after it was turned, in every project.

#### Scenario: Cropped photo
- **WHEN** a photo with a crop is turned
- **THEN** the crop contains the same part of the photo, turned

### Requirement: Select all photos
A user SHALL be able to select all photos that a project shows with one action, on a phone and with the keyboard.

#### Scenario: Phone
- **WHEN** a user starts to select photos and taps "Select all"
- **THEN** all photos that match the filters are selected

#### Scenario: Keyboard
- **WHEN** a user presses Ctrl + A in the grid
- **THEN** all photos are selected instead of the text of the page

### Requirement: Turn photos of the library
A user SHALL be able to turn photos in the library, including those that belong to no project, and to undo it.

#### Scenario: Selection
- **WHEN** a user turns selected photos in the library
- **THEN** they are shown upright without loading the library again, stay selected, and a message offers to undo it

#### Scenario: Open photo
- **WHEN** a user turns the open photo of the library
- **THEN** it is shown upright, and in all of its projects as well

#### Scenario: Photo of another user
- **WHEN** a request names a photo of another user
- **THEN** that photo does not change

### Requirement: Upright after the import
A new photo that lies on its side SHALL be turned upright soon after the import when its file does not note an orientation and its content clearly shows where the top is. No photo SHALL leave the server for this.

#### Scenario: Orientation was lost
- **WHEN** a wide photo without a note about its orientation is imported and its content lies on its side
- **THEN** it is shown upright, and its original file does not change

#### Scenario: Orientation is known
- **WHEN** the file notes an orientation, or the photo is tall
- **THEN** Arciva does not turn it any further

#### Scenario: No clear top
- **WHEN** the content does not clearly show where the top is
- **THEN** the photo stays as it is

#### Scenario: Large import
- **WHEN** a user imports thousands of photos without a note about their orientation
- **THEN** they arrive as fast as photos with one, and are looked at when the import has a pause

#### Scenario: Turned by the user
- **WHEN** a user turns a photo, also while it waits for this, and it is processed again
- **THEN** it stays the way the user turned it

### Requirement: Turn upright on request
A user SHALL be able to have selected photos of a project or the library checked, so that those that are not upright are turned in one step that can be undone.

#### Scenario: Selection
- **WHEN** a user selects photos and chooses "Turn upright"
- **THEN** only those that are not upright are turned, each in its own direction, and a message names their number and offers to undo it

#### Scenario: Nothing to turn
- **WHEN** no photo clearly needs to be turned
- **THEN** a message says so
