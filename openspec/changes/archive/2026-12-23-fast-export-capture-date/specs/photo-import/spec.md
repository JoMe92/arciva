## ADDED Requirements

### Requirement: Capture date from the camera
The capture date SHALL be the time at which the camera took the photo. The time of the last change SHALL only be used if the file has no other date.

#### Scenario: Edited later
- **WHEN** a photo taken in 2020 and changed in 2024 is imported
- **THEN** its capture date is in 2020

#### Scenario: Imported before
- **WHEN** a photo was imported with the date of its last change and the worker starts
- **THEN** its capture date is corrected
