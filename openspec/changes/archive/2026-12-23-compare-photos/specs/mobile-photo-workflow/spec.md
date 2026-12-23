## ADDED Requirements

### Requirement: Compare photos
With two to four photos selected in a project, the system SHALL offer to show them together on the whole screen, with their adjustments. Zoom and position SHALL be the same for all of them. Each photo SHALL be shown as large as the format of the screen allows, and have its own controls to rate, pick, reject, and take it out of the comparison.

#### Scenario: Which one is sharp
- **WHEN** a user compares two photos and double taps a face in one of them
- **THEN** both photos are magnified at the same place and show their real pixels

#### Scenario: Reject one of them
- **WHEN** a user rejects a photo in the comparison
- **THEN** only this photo is rejected and can still be told apart from the others

#### Scenario: Narrow it down
- **WHEN** a user takes a photo out of a comparison of three
- **THEN** the other two become larger, and nothing else changes about the photo

#### Scenario: Leave on a phone
- **WHEN** a user goes back with the gesture of the phone
- **THEN** the photos are shown as before, and the same ones are selected
