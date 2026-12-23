## ADDED Requirements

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
