## ADDED Requirements

### Requirement: Actions for a selection
While photos are being selected on a compact screen, the main actions for them SHALL take the place of the navigation, with a text on each button and a touch area at least 44 px high.

#### Scenario: Project
- **WHEN** a user selects three photos of a project at 360×640
- **THEN** edit, turn, export and remove are at the bottom of the screen and apply to those three photos

#### Scenario: Low screen
- **WHEN** a user selects photos at 844×390
- **THEN** the same actions are at the left edge and all of them are visible

#### Scenario: Nothing selected yet
- **WHEN** the select mode starts
- **THEN** the actions are shown but cannot be used

#### Scenario: Done
- **WHEN** the user taps "Done"
- **THEN** the navigation is back

### Requirement: Cull a selection
On a compact screen a user SHALL be able to rate, pick, reject and label all selected photos at once.

#### Scenario: Rate three photos
- **WHEN** three photos are selected and the user taps the fourth star
- **THEN** all three are rated four stars

#### Scenario: Different states
- **WHEN** one of two selected photos is picked and the user taps "Pick"
- **THEN** both are picked

#### Scenario: Remove a rating
- **WHEN** the user taps the star that is the current rating
- **THEN** the photos have no rating
