## ADDED Requirements

### Requirement: Exports without waiting
The time of an export SHALL be spent on the photo. The metadata tool SHALL stay open between exports, and the server SHALL report a finished photo or export as soon as it is finished.

#### Scenario: Several photos on a phone
- **WHEN** three photos are exported as single images one after the other
- **THEN** the metadata tool is started at most once

#### Scenario: Finished export
- **WHEN** a client asks for the state of an export and names the number of files it knows
- **THEN** the answer comes when another file is finished or the export has ended, and after 10 seconds at the latest

#### Scenario: Metadata tool fails
- **WHEN** the place cannot be removed from a copied original
- **THEN** the export fails

### Requirement: Exported files keep their names
An exported file SHALL have the name of its original with the ending of its new type. Only characters that a common system does not allow SHALL be replaced. Files with the same name SHALL get a number, without regard to upper and lower case.

#### Scenario: Name of a camera
- **WHEN** the photo "IMG_1234.HEIC" is exported as JPEG
- **THEN** the file is called "IMG_1234.jpg"

#### Scenario: Same name twice
- **WHEN** two photos called "IMG_1.jpg" are exported together, as an archive or as single images
- **THEN** the files are called "IMG_1.jpg" and "IMG_1-1.jpg"
