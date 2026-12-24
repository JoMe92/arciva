## ADDED Requirements

### Requirement: Readable sliders
A slider with two directions SHALL rest in the middle for a photo without edits and show 0. Changes SHALL be shown with a sign, up to 100, or in a real unit where there is one. Every slider SHALL have a name for screen readers.

#### Scenario: Unedited photo
- **WHEN** a user opens the exposure tool for a photo without edits
- **THEN** exposure, contrast, highlights and shadows rest in the middle and show 0

#### Scenario: Unequal range
- **WHEN** a user moves the contrast to its left or right end
- **THEN** it shows −100 or +100

### Requirement: Reset a single value
A changed value SHALL be highlighted and offer a reset that leaves all other values as they are. The reset can be undone.

#### Scenario: Reset with a finger
- **WHEN** a user has changed exposure and contrast and taps the value of the contrast
- **THEN** the contrast is 0 again and the exposure stays

### Requirement: Saturation of the whole photo
A user SHALL be able to change the saturation and the vibrance of a whole photo. Vibrance changes pale colors more than strong ones. Preview and export MUST show the same result.

#### Scenario: Black and white
- **WHEN** a user moves the saturation to −100 and exports the photo
- **THEN** the exported photo contains only gray

#### Scenario: Gray areas
- **WHEN** a user raises saturation and vibrance
- **THEN** gray areas stay gray

### Requirement: Hue of a color range
The hue of a color range SHALL be shifted by at most 30 degrees to both sides.

#### Scenario: Value of an earlier version
- **WHEN** a photo with a saved hue beyond the range is opened
- **THEN** the shift is 30 degrees
