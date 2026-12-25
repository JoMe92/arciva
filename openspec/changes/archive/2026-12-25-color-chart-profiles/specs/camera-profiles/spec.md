## ADDED Requirements

### Requirement: Own profiles and calibrations
The tool SHALL list the finished film profiles of the user beside the built-in ones. A calibration and a white balance from a color chart SHALL be applied before the profile, so that all can be chosen independently. The edits SHALL contain their values.

#### Scenario: Calibration with a look
- **WHEN** a photo has a calibration and the user chooses "Classic Chrome"
- **THEN** it is developed with the calibrated colors in this look

#### Scenario: Copied edits
- **WHEN** the look of a photo is saved or copied to another one
- **THEN** its profile is part of it, but the calibration only if the user chooses it
