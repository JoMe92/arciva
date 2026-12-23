## ADDED Requirements

### Requirement: Imported photos are processed at once
The processing of an uploaded photo SHALL begin within 0.2 seconds if the worker is idle.

#### Scenario: Single photo
- **WHEN** one photo is uploaded while nothing else is processed
- **THEN** its processing begins within 0.2 seconds
