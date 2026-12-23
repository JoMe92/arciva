## ADDED Requirements

### Requirement: Photo on the whole screen
A single tap on an open photo SHALL hide all controls, in projects and in the library, and the next one SHALL show them again. On computers, the key F and a button SHALL do the same. Swiping, pinching, double tap and the keys for ratings SHALL keep working.

#### Scenario: Phone held sideways
- **WHEN** a user taps an open photo at 844×390
- **THEN** the photo uses the full height of the screen

#### Scenario: Next photo
- **WHEN** a user swipes while the controls are hidden
- **THEN** the next photo is shown, also without controls

#### Scenario: Double tap
- **WHEN** a user double taps the photo
- **THEN** it is magnified and the controls stay as they are

#### Scenario: Back to the grid
- **WHEN** a user goes back while the controls are hidden and opens another photo
- **THEN** the controls are shown

### Requirement: Position of the open photo
On compact screens the header SHALL show which of how many photos is open.

#### Scenario: Fourth photo
- **WHEN** a user opens the fourth of 23 photos
- **THEN** the header shows "4 of 23"
