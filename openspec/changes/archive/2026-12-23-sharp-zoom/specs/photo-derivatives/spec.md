## ADDED Requirements

### Requirement: Real pixels while zoomed in
While a photo is magnified beyond its preview, the detail view SHALL show the visible part from the original in the resolution of the screen, with the adjustments that are shown. Until it has arrived, and if it cannot be loaded, the preview SHALL stay visible. RAW photos use the full preview of the camera.

#### Scenario: Check the focus
- **WHEN** a user magnifies a photo with 24 megapixels four times
- **THEN** the visible part shows details that the preview with 2048 pixels does not have

#### Scenario: Adjusted photo
- **WHEN** the photo has a crop and adjustments, or has been turned
- **THEN** the visible part has them as well and lies exactly on the preview

#### Scenario: Move around
- **WHEN** a user moves a magnified photo on a Raspberry Pi 5 whose first part has been shown
- **THEN** the server needs less than 100 milliseconds for the next part

#### Scenario: Photo of somebody else
- **WHEN** a part of a photo of another account is requested
- **THEN** the server answers that there is no such photo
