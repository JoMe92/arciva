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
- **WHEN** a user crops on a phone that is held upright
- **THEN** the whole photo, the aspect ratios, the angle and Done are visible without scrolling the page

#### Scenario: Controls stay in the panel
- **WHEN** a user opens the part "Crop", on any device
- **THEN** ratio and angle are in the panel, the first change shows the frame on the photo, and neither the controls nor the parts of the edits move

#### Scenario: Photo keeps its place
- **WHEN** a user starts to crop on a wide screen
- **THEN** the film strip and the ratings below the photo keep their room, and cannot be used until the crop ends

#### Scenario: Header keeps its place
- **WHEN** a user starts to crop on a wide screen
- **THEN** "Auto" and "Compare" in the header stay where they are, and cannot be used until the crop ends

#### Scenario: Only the keyboard
- **WHEN** a user presses "Crop photo" with the keyboard, moves the frame with the arrow keys and presses "Done"
- **THEN** the frame has the focus from the start, and "Change crop" has it at the end

#### Scenario: Low screen
- **WHEN** a user crops on a phone of 360×640 pixels, or on one that lies on its side
- **THEN** "Cancel" and "Done" are in sight at the lower edge of the panel, while ratio and angle scroll above them

#### Scenario: Large text
- **WHEN** a user crops on a phone with text at 200 %
- **THEN** the parts, the tools and the bar with "Cancel" and "Done" scroll together, the bar comes after the tools, and at least two controls can be seen

#### Scenario: Panel without the edits
- **WHEN** a user collapses the panel or shows the information while cropping on a wide screen
- **THEN** the controls are below the photo until the crop is confirmed or canceled

### Requirement: Keep an aspect ratio
The frame SHALL keep a chosen aspect ratio until another one is chosen.

#### Scenario: Scan of film
- **WHEN** a user chooses a ratio for a developed scan that was cropped to its picture
- **THEN** the frame is the largest of this shape inside of the picture, so that nothing of the holder shows
- **AND** another ratio starts from the whole picture again, and only dragging the frame or "Reset" makes it larger

#### Scenario: Portrait photo
- **WHEN** a user chooses 4:3 for a portrait photo
- **THEN** the frame is 3:4 and can be turned to 4:3

#### Scenario: Own ratio
- **WHEN** a user chooses "Own" and enters 2.39 and 1
- **THEN** the frame gets this shape, and keeps it like any other ratio

#### Scenario: Unusable numbers
- **WHEN** a user enters nothing, zero or text for an own ratio
- **THEN** the field is marked, and the frame stays as it is

#### Scenario: Reopen
- **WHEN** a user opens the crop of a photo again
- **THEN** the stored frame, aspect ratio and angle are shown

#### Scenario: Format for a post or story
- **WHEN** a user turns the frame of a landscape photo, before or after choosing a format
- **THEN** the formats are called 4:5 and 9:16, and the frame is upright

### Requirement: Straighten without empty corners
The frame SHALL only contain parts of the photo.

#### Scenario: Turned photo
- **WHEN** a user turns the photo
- **THEN** the frame becomes small enough to exclude the empty corners

### Requirement: Mirror photos
A user SHALL be able to mirror a photo left to right and top to bottom. The photo SHALL show the same part as before, mirrored, with its angle, perspective, masks and repairs. The original file MUST NOT change.

#### Scenario: Cropped photo
- **WHEN** a user mirrors a photo that is cropped at its left edge and straightened
- **THEN** the same part is shown mirrored, and mirroring again brings the photo back as it was

#### Scenario: Several photos
- **WHEN** a user mirrors several photos with different crops
- **THEN** each is mirrored with its own crop, as one step in the undo history

### Requirement: Confirm or cancel
A crop SHALL be stored only when the user confirms it or goes on to another part of the edits, and SHALL be one step in the undo history.

#### Scenario: Cancel
- **WHEN** a user changes the frame and cancels, or leaves the edits with "back" of the phone or the browser
- **THEN** the photo looks as before, and the frame is gone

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
