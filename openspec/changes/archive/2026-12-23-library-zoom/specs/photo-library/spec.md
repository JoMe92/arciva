## ADDED Requirements

### Requirement: Zoom in the library
The photo viewer of the library SHALL magnify a photo with a pinch, a double tap or double click, the mouse wheel, and the keys "+" and "-", around the place where the fingers or the pointer are. The controls of the viewer SHALL keep their size. A magnified photo SHALL show the real pixels of the original as soon as they have arrived.

#### Scenario: Double tap
- **WHEN** a user double taps a place of the photo
- **THEN** the photo is magnified and that place stays below the finger
- **AND** another double tap shows the whole photo again

#### Scenario: Look around
- **WHEN** a user drags a magnified photo with one finger or the mouse
- **THEN** the photo moves up to its edges, and no other photo is shown

#### Scenario: Next photo
- **WHEN** a user goes to another photo while one is magnified
- **THEN** the other photo is shown as a whole

#### Scenario: Keyboard
- **WHEN** a user presses "+", "-" or "0" in the viewer
- **THEN** the photo is magnified, reduced, or shown as a whole
