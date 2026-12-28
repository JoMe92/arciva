## ADDED Requirements

### Requirement: A place for the profiles
Calibrations, film profiles and lookup tables SHALL be on one page that is a place of the main navigation, not a page of the library. Calibrations SHALL be listed by camera. A user SHALL be able to calibrate a camera from this page with a RAW photo of the library, without a project. This SHALL save the calibration and SHALL NOT change a photo.

#### Scenario: Two cameras
- **WHEN** a user has calibrations of two cameras
- **THEN** each camera is a heading with its calibrations below it

#### Scenario: Calibrate from the page
- **WHEN** a user chooses "Calibrate a camera…", chooses a RAW photo of a chart and saves
- **THEN** the calibration is listed below its camera, and no photo has changed

#### Scenario: No calibration yet
- **WHEN** a user without calibrations opens the page
- **THEN** it says what is needed for one, and offers to begin
