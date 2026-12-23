## ADDED Requirements

### Requirement: Room for the photo on wide screens
On wide screens, an open project SHALL give the photo at least half of the width at 1440 px with both side panels open. The side panels SHALL fill their columns without gaps around them. A width that the user has chosen SHALL be kept.

#### Scenario: Both panels open
- **WHEN** a project is opened at 1440×900 for the first time
- **THEN** the area of the photo is at least 720 px wide

#### Scenario: Chosen width
- **WHEN** a user has made a panel wider and opens the project again
- **THEN** the panel has the chosen width

### Requirement: Zoom on the photo
On wide screens, the controls to zoom in, zoom out and fit the photo SHALL be on the photo. While zoomed in, an overview SHALL show the photo with its adjustments and mark the visible part. The overview SHALL move the visible part when it is clicked or dragged.

#### Scenario: Zoom in
- **WHEN** a user zooms into a photo with the controls
- **THEN** the overview appears and marks the visible part

#### Scenario: Fit
- **WHEN** a user chooses to fit the photo
- **THEN** the whole photo is visible and the overview disappears

#### Scenario: Move the visible part
- **WHEN** a user clicks a corner of the overview
- **THEN** the photo shows that corner

### Requirement: Cull with the mouse
On wide screens, stars, pick, reject and colour label SHALL be available below the photo and below the grid. They SHALL apply to the selected photos, and be disabled while no photo is selected. The tiles of the grid SHALL show these values, and nothing for photos without them.

#### Scenario: Rate a photo in the detail view
- **WHEN** a user clicks the fourth star below a photo
- **THEN** the photo has four stars

#### Scenario: Reject several photos in the grid
- **WHEN** a user selects three photos in the grid and clicks reject
- **THEN** all three are rejected
