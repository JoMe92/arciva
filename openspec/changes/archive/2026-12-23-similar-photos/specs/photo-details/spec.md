## ADDED Requirements

### Requirement: Decisions about a photo in its info
The info SHALL list rating, color label and whether the photo was picked or rejected only if there is one.

#### Scenario: Nothing decided
- **WHEN** a photo has no rating, no color label and was neither picked nor rejected
- **THEN** its info has no rows for them
