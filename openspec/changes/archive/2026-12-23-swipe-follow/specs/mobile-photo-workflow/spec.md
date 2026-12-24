## MODIFIED Requirements

### Requirement: Gesture navigation
The compact detail view and the viewer of the library SHALL support swiping between photos, pinch to zoom, and double tap to toggle zoom. During a swipe the photo SHALL follow the finger, with the neighbouring photo beside it. Zooming SHALL keep the place below the fingers or the pointer where it is, and reach at least the real pixels of the photo.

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

#### Scenario: Swipe that is too short
- **WHEN** a user moves the photo slowly by a tenth of the screen and lifts the finger
- **THEN** the photo slides back

#### Scenario: Fast swipes
- **WHEN** a user swipes again while the photo is still sliding into place
- **THEN** the second swipe counts as well

#### Scenario: Last photo
- **WHEN** a user swipes to the left on the last photo
- **THEN** the photo gives way a little, slides back and stays
