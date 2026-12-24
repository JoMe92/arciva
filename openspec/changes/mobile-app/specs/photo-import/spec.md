## ADDED Requirements

### Requirement: Send only what is missing
A device SHALL be able to ask with the SHA-256 checksums of its files which of them the account already has. The answer SHALL tell new, present, trashed and deleted files apart. A file whose upload broke off, or whose original is lost, SHALL count as new. Nothing SHALL be told about the files of other accounts.

#### Scenario: The same files again
- **WHEN** a device asks for the files of an event that were imported from another device
- **THEN** all of them are present, with the photo each one belongs to

#### Scenario: Import in the browser
- **WHEN** a user imports a photo again over HTTPS that the account already has
- **THEN** its bytes are not sent, and it gets the project and the folder of the new import

#### Scenario: Copy with other metadata
- **WHEN** a file was merged into a photo with the same pixels
- **THEN** it is present, too

#### Scenario: File of another account
- **WHEN** only another account has a file
- **THEN** it is new

## MODIFIED Requirements

### Requirement: Failed uploads
A photo that cannot be uploaded SHALL NOT stop the others. It SHALL be named with the reason and offered for another try.

#### Scenario: Connection breaks
- **WHEN** the connection breaks for two of ten photos
- **THEN** eight are imported, and one tap uploads the other two

#### Scenario: Large file
- **WHEN** the connection breaks or the server restarts after most of a file arrived, and the upload is tried again
- **THEN** only the rest is sent

#### Scenario: Damaged on the way
- **WHEN** a file does not have the checksum that the device announced
- **THEN** it is refused, and can be sent again

#### Scenario: Upload never finished
- **WHEN** the upload of a photo broke off more than a day ago
- **THEN** it no longer takes a place in the project

#### Scenario: Imported again after a break
- **WHEN** a photo is imported again whose first upload did not finish
- **THEN** it is stored and processed like a new one

#### Scenario: Photo cannot be processed
- **WHEN** a photo in a project could not be processed, or its file is missing
- **THEN** the grid and the film strip mark it as an error, and show a placeholder if there is no picture of it

#### Scenario: Picture is gone
- **WHEN** the small picture of a photo cannot be loaded
- **THEN** the placeholder takes its place, and it is not asked for again until it changes
