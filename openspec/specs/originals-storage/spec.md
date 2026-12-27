# originals-storage Specification

## Purpose
Where the originals are, and what happens while that place cannot be reached.

## Requirements

### Requirement: A place for the originals
The server SHALL be able to keep the originals and their sidecar files in another folder than everything else, such as a network drive. Uploads, previews, edits and the database SHALL stay where they are. Moving the originals SHALL NOT change what the database says about them.

#### Scenario: Import
- **WHEN** a photo is imported while the originals are on another disk
- **THEN** its copy is compared with the upload before the upload is deleted, and the previews are on the server

#### Scenario: Power failure
- **WHEN** the power fails right after a photo was reported as imported
- **THEN** its original is complete, because it was written to the disk before it got its name

#### Scenario: Existing photos
- **WHEN** the command to move the originals is run
- **THEN** every copy is compared, the folder is used from then on, and the old files are kept

#### Scenario: The drive is not connected during the move
- **WHEN** the folder does not exist or is on the same disk as the previews
- **THEN** nothing is copied, and the command says why

### Requirement: Folders that people can read
Originals SHALL be stored as `<account>/<year>/<month>/<name of the file>`, by the capture date that Arciva shows. Photos without one SHALL be in a folder `undated`. Characters that common drives do not accept SHALL be replaced. A photo SHALL never replace another file.

#### Scenario: Same name
- **WHEN** another photo in the month has the same name, also if only upper and lower case differ
- **THEN** a number is added to the name of the new one

#### Scenario: RAW and JPEG
- **WHEN** the files of a shot are imported in any order
- **THEN** they have the same name and number, and a photo of another shot does not share them

#### Scenario: Two accounts
- **WHEN** two accounts have photos of the same name and month
- **THEN** the photos are in different folders

#### Scenario: Corrected date
- **WHEN** the capture date of a photo changes to another month
- **THEN** its file moves there, together with its `.xmp` file

#### Scenario: Interrupted
- **WHEN** Arciva stops or the drive disappears while a file is moved
- **THEN** the photo is found again, and the move is finished later

#### Scenario: Name without its file
- **WHEN** a photo is imported and its name is reserved, but its file has not arrived there yet
- **THEN** nobody gets the empty file as a photo, and looking at the photo notes no warning

#### Scenario: Photos of earlier versions
- **WHEN** Arciva is updated
- **THEN** existing files keep their names until the command to sort them is run

#### Scenario: File that is lost
- **WHEN** the worker finds no file for a photo that belongs into another folder
- **THEN** it leaves the photo alone for a week, also after a restart, unless the user changes the date again

### Requirement: New RAW photos stay near
While the originals are on another disk, the server SHALL keep a copy of each new RAW photo on its own disk until the photo is developed, if at least 10 GB are free. The copies SHALL be removed after a week at the latest, and as soon as less is free. The original on the drive SHALL be complete before the photo counts as imported, with or without a copy.

#### Scenario: Large import to a NAS
- **WHEN** a thousand RAW photos are imported and developed
- **THEN** none of them is loaded from the NAS again

#### Scenario: Disk nearly full
- **WHEN** less than 10 GB are free
- **THEN** the copies are deleted, and developing reads from the drive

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

### Requirement: Folders of the server stay private
Only the owner of the server SHALL see the folder of the originals. Messages about failed imports SHALL NOT contain folders of the server.

#### Scenario: Another account
- **WHEN** an account that does not own the server asks for the place of the originals
- **THEN** it learns whether the drive is connected, but not the folder
