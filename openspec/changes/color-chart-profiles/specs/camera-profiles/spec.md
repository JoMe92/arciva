## ADDED Requirements

### Requirement: Own profiles and calibrations
The profile tool SHALL list the own profiles of the user beside the built-in ones. A calibration SHALL be applied before the profile, so that both can be chosen independently. Both SHALL be saved, undone, reset, copied and exported like the other edits.

#### Scenario: Calibration with a look
- **WHEN** a photo has a calibration and the user chooses "Classic Chrome"
- **THEN** it is developed with the calibrated colors in this look

#### Scenario: Export
- **WHEN** a photo with a calibration is exported
- **THEN** the exported picture has the colors that the editor shows

#### Scenario: Faithful colors
- **WHEN** a user chooses the profile "Faithful"
- **THEN** the photo has only a tone curve, and no color is changed for its look
