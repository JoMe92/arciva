# originals-storage Specification

## Purpose
Where the originals are, and what happens while that place cannot be reached.

## Requirements

### Requirement: A place for the originals
The server SHALL be able to keep the originals and their sidecar files in another folder than everything else, such as a network drive. Uploads, previews, edits and the database SHALL stay where they are. Moving the originals SHALL NOT change what the database says about them.

#### Scenario: Import
- **WHEN** a photo is imported while the originals are on another disk
- **THEN** its copy is compared with the upload before the upload is deleted, and the previews are on the server

#### Scenario: Existing photos
- **WHEN** the command to move the originals is run
- **THEN** every copy is compared, the folder is used from then on, and the old files are kept

#### Scenario: The drive is not connected during the move
- **WHEN** the folder does not exist or is on the same disk as the previews
- **THEN** nothing is copied, and the command says why

### Requirement: Notice a missing drive
Arciva SHALL recognise the folder by a mark, and SHALL NOT write to a folder without it. A drive that does not answer SHALL NOT block requests that do not need it. The settings SHALL show whether the drive is connected and how much space is free.

#### Scenario: Import without the drive
- **WHEN** photos are uploaded while the drive is gone
- **THEN** they wait on the server, the project says so, and they are processed without another upload once the drive is back

#### Scenario: Gone during an import
- **WHEN** the drive disappears while a photo is processed
- **THEN** the photo waits, and nothing is written to the empty folder

#### Scenario: The drive disappears before a RAW photo is developed
- **WHEN** an imported RAW photo still shows the picture of the camera and the drive is gone
- **THEN** it keeps that picture, and is developed once the drive is back

#### Scenario: Looking at photos
- **WHEN** the drive is gone
- **THEN** the library, projects and previews work, and an export says that the storage is not connected

#### Scenario: Trash
- **WHEN** a user deletes photos for good while the drive is gone
- **THEN** nothing is deleted, and the user learns why

#### Scenario: Another drive
- **WHEN** another drive is connected at the same place
- **THEN** it counts as not connected
