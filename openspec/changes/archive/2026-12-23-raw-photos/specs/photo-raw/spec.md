## ADDED Requirements

### Requirement: One look for RAW photos
The system SHALL develop RAW photos from their sensor data, and the screen, the magnified view and exports SHALL show the same result. It SHALL be about as bright as the picture that the camera stored in the file.

#### Scenario: Export without edits
- **WHEN** a user exports a RAW photo that has no paired JPEG
- **THEN** the file looks like the photo on the screen

#### Scenario: Small picture in the file
- **WHEN** a camera stored only a small picture in the RAW file
- **THEN** the photo is sharp on the screen and can be magnified to all its pixels

#### Scenario: Photo taken upright
- **WHEN** the camera was held upright
- **THEN** the developed photo is upright

#### Scenario: Unknown compression
- **WHEN** the sensor data cannot be read, but the file contains a picture with all pixels
- **THEN** that picture is shown, edited and exported

### Requirement: Corrected lenses
The system SHALL correct bent lines and dark corners in RAW photos if the camera did so in the picture that it stored in the file.

#### Scenario: Compact camera with a bent wide angle
- **WHEN** straight lines are bent in the sensor data, but straight in the picture of the camera
- **THEN** they are straight in the developed photo

#### Scenario: Lens without visible errors
- **WHEN** the sensor data and the picture of the camera show the same lines and corners
- **THEN** the developed photo keeps every pixel in its place

### Requirement: RAW photos of all common cameras
The system SHALL treat the RAW files of all common camera makers alike in import, pairs and filters.

#### Scenario: Pentax and Samsung
- **WHEN** a user imports a PEF or SRW file and the JPEG file of the same name
- **THEN** they form a pair of RAW and JPEG

### Requirement: Full quality in exports
Exports of RAW photos as PNG or TIFF SHALL have 16 bits per color if the photo is neither changed nor resized.

#### Scenario: TIFF for another program
- **WHEN** a user exports a RAW photo without edits as TIFF in full size
- **THEN** the file has 16 bits per color
