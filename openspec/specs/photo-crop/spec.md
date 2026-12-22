# photo-crop Specification

## Purpose
Choosing the visible part of a photo, straightening it, and applying the same crop to several photos.

## Requirements

### Requirement: Choose the visible part
A user SHALL be able to choose any part of a photo with a frame on the photo, by touch, mouse or keyboard.

#### Scenario: Resize
- **WHEN** a user drags a corner of the frame
- **THEN** the opposite corner stays in place and the frame follows the pointer

#### Scenario: Move
- **WHEN** a user drags inside the frame
- **THEN** the frame moves and keeps its size

#### Scenario: Controls on a phone
- **WHEN** the crop mode is open on a phone
- **THEN** the whole photo, the aspect ratios, the angle and Done are visible without scrolling the page

### Requirement: Keep an aspect ratio
The frame SHALL keep a chosen aspect ratio until another one is chosen.

#### Scenario: Portrait photo
- **WHEN** a user chooses 4:3 for a portrait photo
- **THEN** the frame is 3:4 and can be turned to 4:3

#### Scenario: Reopen
- **WHEN** a user opens the crop of a photo again
- **THEN** the stored frame, aspect ratio and angle are shown

### Requirement: Straighten without empty corners
The frame SHALL only contain parts of the photo.

#### Scenario: Turned photo
- **WHEN** a user turns the photo
- **THEN** the frame becomes small enough to exclude the empty corners

### Requirement: Confirm or cancel
A crop SHALL be stored only when the user confirms it, and SHALL be one step in the undo history.

#### Scenario: Cancel
- **WHEN** a user changes the frame and cancels
- **THEN** the photo looks as before

#### Scenario: Export
- **WHEN** a cropped photo is exported
- **THEN** the exported file shows exactly the chosen part

### Requirement: Adjust several photos
An adjustment for several photos SHALL leave their other adjustments unchanged and SHALL be stored for each of them.

#### Scenario: Exposure for photos with different crops
- **WHEN** a user changes the exposure of several photos
- **THEN** each photo keeps its own crop

#### Scenario: Photos of different shape
- **WHEN** a user applies a 1:1 crop to landscape and portrait photos
- **THEN** every photo gets a 1:1 crop
