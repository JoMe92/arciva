## MODIFIED Requirements

### Requirement: Gesture navigation
The compact detail view SHALL support swiping between photos, pinch to zoom, and double tap to toggle zoom. Zooming SHALL keep the place below the fingers or the pointer where it is, and reach at least the real pixels of the photo.

#### Scenario: Swipe
- **WHEN** a user swipes left on an unzoomed photo
- **THEN** the next photo is shown

#### Scenario: Zoomed photo
- **WHEN** a photo is zoomed in and the user drags
- **THEN** the photo is panned and the current photo does not change

#### Scenario: Zoom to a face
- **WHEN** a user double taps a face near the edge of the photo
- **THEN** the magnified photo shows the face

#### Scenario: Two fingers
- **WHEN** a user moves both fingers during a pinch
- **THEN** the photo follows them
