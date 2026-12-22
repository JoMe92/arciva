## ADDED Requirements

### Requirement: The opened photo comes first
When a photo is opened, nothing else SHALL compete with loading it.

#### Scenario: From the grid
- **WHEN** a photo is opened from the grid
- **THEN** its placeholder and the strip show the images already loaded for the grid without new requests

#### Scenario: Neighbours
- **WHEN** the opened photo is still loading
- **THEN** its neighbours are not requested yet, and are loaded ahead afterwards

#### Scenario: Edited photos
- **WHEN** a project with edited photos is open
- **THEN** the renderer is started before one of them is opened

#### Scenario: Details arrive later
- **WHEN** an edited photo is opened and its details are still loading
- **THEN** it is drawn with the edits known from the list, never without them

#### Scenario: Photo without a capture date
- **WHEN** such a photo is opened again
- **THEN** its original file is not read again
