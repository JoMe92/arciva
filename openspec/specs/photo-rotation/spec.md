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
