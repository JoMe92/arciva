## ADDED Requirements

### Requirement: Zoom reserve in the direction of movement
The viewer SHALL request only a small border on first zoom or after a jump.
It SHALL keep screen resolution throughout the visible area and may extend
the border in the direction of a pan, less on a limited connection.

#### Scenario: Check focus
- **WHEN** a user zooms to 100 percent in the centre of a large photo
- **THEN** the first region includes every visible pixel with about five percent extra on each side

#### Scenario: Pan on a fast connection
- **WHEN** a user moves right within the same magnification
- **THEN** the next region can include more pixels on the right so another small step needs no request

## MODIFIED Requirements

### Requirement: Fitting grid images
The system SHALL provide grid images with a long edge of 256, 512 and 1024 px for every photo, and grids and project covers SHALL load the smallest one that looks sharp on the screen.

#### Scenario: Phone
- **WHEN** a project shows square, 3:2 or 2:3 photos in 125 px square tiles at three pixels per CSS pixel
- **THEN** the tiles load the 512 px images

#### Scenario: Larger tiles on a phone
- **WHEN** a 3:2 or 2:3 photo fills a 190 px square tile at three pixels per CSS pixel with normal data use
- **THEN** the tile loads the 1024 px image to keep the cropped area sharp

#### Scenario: Data Saver on a high-density screen
- **WHEN** the browser requests reduced data use for the same cropped tile
- **THEN** the tile can use the 512 px file if the cropped area keeps at least 1.5 pixels per CSS pixel
- **AND** opening and zooming the photo retain the usual resolution

#### Scenario: Photo imported before this change
- **WHEN** a photo has no 512 px image
- **THEN** the other sizes are offered and the missing one is created in the background from the existing preview

#### Scenario: Photo without a usable file
- **WHEN** the missing image cannot be created, because the file is lost or damaged
- **THEN** the worker tries it again after a week, and not at every start

#### Scenario: Import at the same time
- **WHEN** photos are imported while images of older photos are still missing
- **THEN** the older photos wait until the import is over

#### Scenario: Cover of a project
- **WHEN** a cover is shown 435 px wide on a screen with one pixel per CSS pixel
- **THEN** the 512 px image is loaded instead of enlarging the 256 px one
