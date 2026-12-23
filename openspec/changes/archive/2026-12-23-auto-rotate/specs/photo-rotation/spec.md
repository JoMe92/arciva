## ADDED Requirements

### Requirement: Upright after the import
A new photo that lies on its side SHALL be turned upright during the import when its file does not note an orientation and its content clearly shows where the top is. No photo SHALL leave the server for this.

#### Scenario: Orientation was lost
- **WHEN** a wide photo without a note about its orientation is imported and its content lies on its side
- **THEN** it is shown upright, and its original file does not change

#### Scenario: Orientation is known
- **WHEN** the file notes an orientation, or the photo is tall
- **THEN** the import does not turn it any further

#### Scenario: No clear top
- **WHEN** the content does not clearly show where the top is
- **THEN** the photo stays as it is

#### Scenario: Turned by the user
- **WHEN** a user turns a photo and it is processed again
- **THEN** it stays the way the user turned it

### Requirement: Turn upright on request
A user SHALL be able to have selected photos of a project or the library checked, so that those that are not upright are turned in one step that can be undone.

#### Scenario: Selection
- **WHEN** a user selects photos and chooses "Turn upright"
- **THEN** only those that are not upright are turned, each in its own direction, and a message names their number and offers to undo it

#### Scenario: Nothing to turn
- **WHEN** no photo clearly needs to be turned
- **THEN** a message says so
