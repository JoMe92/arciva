## MODIFIED Requirements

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
