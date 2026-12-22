## ADDED Requirements

### Requirement: Only visible photos are rendered
Grid and filmstrip SHALL create elements only for photos on the screen and close to it, while the scroll bar reflects all photos.

#### Scenario: Scroll through a large project
- **WHEN** a user scrolls to the end of a project with 5,000 photos
- **THEN** the last photo is shown and the page has elements for less than 200 photos

#### Scenario: Back from a photo
- **WHEN** a user opens a photo far down in the grid and goes back on a phone
- **THEN** the grid is at the same position
