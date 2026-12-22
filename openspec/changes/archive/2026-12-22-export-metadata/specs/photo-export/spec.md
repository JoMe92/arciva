## ADDED Requirements

### Requirement: Exports keep capture data
An exported photo SHALL contain the capture time, camera, lens and exposure values, and the copyright, title, description and keywords of its original.

#### Scenario: Edited photo
- **WHEN** a rotated photo with capture time and copyright is exported as JPEG
- **THEN** the file contains both, and is shown upright

### Requirement: Location only on request
An exported photo SHALL contain the place where it was taken only if the user chose this for the export.

#### Scenario: Default
- **WHEN** a photo with GPS data is exported without further choices
- **THEN** the file contains no GPS data

#### Scenario: Copied file
- **WHEN** an unedited TIFF with GPS data is exported as TIFF without choosing the location
- **THEN** the file contains no GPS data

#### Scenario: Chosen
- **WHEN** a user chooses "Include location"
- **THEN** the file contains the GPS data of the original
