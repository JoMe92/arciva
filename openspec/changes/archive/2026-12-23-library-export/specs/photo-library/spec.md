## ADDED Requirements

### Requirement: Export and share in the library
The library SHALL offer to export the selected photos and the photo in the viewer, on phones including the share sheet of the device.

#### Scenario: Selected photos
- **WHEN** photos of the library are selected
- **THEN** "Export" is among the actions, on a phone at the bottom of the screen

#### Scenario: One photo
- **WHEN** a user chooses "Export" or presses E in the viewer
- **THEN** the export dialog opens for this photo

### Requirement: Details in the library
The viewer of the library SHALL show capture date, camera, lens and exposure of a photo on request, and all data of its file.

#### Scenario: Open the details
- **WHEN** a user chooses "Details" or presses I in the viewer
- **THEN** capture date, camera, lens, exposure, dimensions, name and size of the file are shown as far as they are known

#### Scenario: Wrong date
- **WHEN** a user chooses the capture date in the details
- **THEN** the date can be changed

#### Scenario: Phone held upright
- **WHEN** a photo is open on a phone that is 360 px wide
- **THEN** its date and its position in the library are readable completely
