## ADDED Requirements

### Requirement: Adjustment tools within one tap
On a phone every adjustment tool SHALL be reachable from a bar that stays visible in the Edit tab, and only the controls of the chosen tool SHALL be shown.

#### Scenario: Open the Edit tab
- **WHEN** a user opens the Edit tab on a 360×640 phone
- **THEN** the photo, the tool bar and the first slider are visible without scrolling

#### Scenario: Change the tool
- **WHEN** a user taps another tool
- **THEN** its controls replace the previous ones at the same place

#### Scenario: Find changes
- **WHEN** a tool changes the photo
- **THEN** its entry in the bar is marked
