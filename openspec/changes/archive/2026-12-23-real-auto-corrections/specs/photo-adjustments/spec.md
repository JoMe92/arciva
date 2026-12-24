## ADDED Requirements

### Requirement: Automatic corrections that suit the photo
The app SHALL derive automatic corrections of exposure, white balance and horizon from the photo itself, and SHALL leave parts alone that need no correction or that offer nothing to go by. Other edits and a crop that somebody chose SHALL stay.

#### Scenario: Dark photo
- **WHEN** a user corrects the exposure of a photo that is too dark
- **THEN** it becomes brighter, and a photo with good brightness keeps it

#### Scenario: Tilted photo
- **WHEN** a user straightens a photo with clear lines that are slightly tilted
- **THEN** the lines are level or upright, and the photo has no empty corners

#### Scenario: Photo with a crop
- **WHEN** a user applies all corrections to a photo that is already cropped
- **THEN** its crop stays as it is

### Requirement: Automatic corrections within reach
The tools for exposure and color SHALL offer "Auto", and the crop tool "Straighten", on every device.

#### Scenario: Phone
- **WHEN** a user opens the exposure tool on a phone
- **THEN** "Auto" is there without opening a menu

### Requirement: Result of an automatic correction
The app SHALL say what was corrected or that there is nothing to correct, and SHALL undo the correction of all photos in one step.

#### Scenario: Selection
- **WHEN** a user corrects several photos at once
- **THEN** a message says how many were corrected and offers to undo it

#### Scenario: Nothing to correct
- **WHEN** a photo needs no correction
- **THEN** a message says so, and the photo stays as it is

#### Scenario: No connection
- **WHEN** the photos cannot be analysed
- **THEN** a message says so
