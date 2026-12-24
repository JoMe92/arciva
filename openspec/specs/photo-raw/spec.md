# photo-raw Specification

## Purpose
How RAW photos are developed, shown and exported, and which files count as RAW.

## Requirements

### Requirement: One look for RAW photos
The system SHALL develop RAW photos from their sensor data, and the screen, the magnified view and exports SHALL show the same result. It SHALL be about as bright as the picture that the camera stored in the file.

#### Scenario: Not developed yet
- **WHEN** a RAW photo was just imported and waits to be developed
- **THEN** it shows the picture of the camera until then, and an export develops it first

#### Scenario: Turned meanwhile
- **WHEN** a user turns or rates a photo that waits to be developed
- **THEN** the developed photo is turned and rated the same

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

### Requirement: New cameras
The system SHALL develop RAW files of cameras that its RAW library does not know yet as well as it can, and SHALL say when their colors are borrowed.

#### Scenario: Colors nobody has measured
- **WHEN** a user opens the profiles of a photo whose camera is unknown
- **THEN** the photo has the colors of a similar camera, and a note says that they may be a little off

#### Scenario: Impossible values for black and white
- **WHEN** the library reads a white level that no sensor has
- **THEN** black is measured at the covered edge of the sensor

#### Scenario: Small RAW file
- **WHEN** a file contains more pixels than the camera shows
- **THEN** the developed photo only has those that the camera shows

### Requirement: Read apart
RAW files SHALL be read in processes of their own, see [photo-import](../photo-import/spec.md). The developed photo SHALL be the same as if it had been read in the application.

#### Scenario: Damaged RAW file
- **WHEN** a RAW file ends the process that reads it
- **THEN** the photo is marked as an error, and the next one is developed
