# photo-adjustments Specification

## Purpose
Feedback while a photo is adjusted, so that it follows the controls without a noticeable delay.

## Requirements

### Requirement: Immediate feedback
While a slider moves, the photo SHALL follow with a smaller render. The full render SHALL replace it when the slider rests or is released.

#### Scenario: Drag a slider
- **WHEN** a user drags a slider of a large photo
- **THEN** the photo is rendered with at most 960 px on the long edge

#### Scenario: Release
- **WHEN** the user releases the slider
- **THEN** the photo is shown in full preview size at the same position and size
