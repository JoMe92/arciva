## MODIFIED Requirements

### Requirement: Details in the library
The viewer of the library SHALL show capture date, camera, lens and exposure of a photo on request, and all data of its file.

#### Scenario: Open the details
- **WHEN** a user chooses "Info" or presses I in the viewer
- **THEN** capture date, camera, lens, exposure, dimensions, name and size of the file are shown as far as they are known

#### Scenario: Wrong date
- **WHEN** a user chooses the capture date in the details
- **THEN** the date can be changed

#### Scenario: Phone held upright
- **WHEN** a photo is open on a phone that is 360 px wide
- **THEN** its date and its position in the library are readable completely
