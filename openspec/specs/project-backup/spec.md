# project-backup Specification

## Purpose
Keeping a project as one file, and bringing it back in the same or another Arciva.

## Requirements

### Requirement: One file for a project
A user SHALL be able to download a project as one ZIP file with its originals, ratings, labels, picks, edits with their images, versions, stacks, cover, the folders its photos were imported from, and the date, texts, place, film data and orientation the user gave them. Photos that are not processed yet, removed or in the trash are left out. An interrupted download SHALL be able to continue. Projects of other accounts MUST NOT be offered.

#### Scenario: File of a photo is gone
- **WHEN** the original of a photo is missing on the server
- **THEN** no backup is made, and the message names the photo

### Requirement: Restore as a new project
A user SHALL be able to restore a backup. It SHALL become a new project of this user, and other projects and the settings of the account MUST NOT change. The start page SHALL offer it beside "New project". The dialog MUST NOT close while the backup is sent or unpacked, unless the user stops it.

#### Scenario: Another account
- **WHEN** a backup is restored in another account or on another server
- **THEN** the project has the same photos, ratings, edits, versions and stacks, and the photos are processed like imported ones

#### Scenario: Photo is already there
- **WHEN** the account already has a photo of the backup
- **THEN** this photo is used, keeps its date, texts and orientation, and the edits are turned to fit it

### Requirement: Only whole backups
A file that is damaged, not complete, packed again, or no backup SHALL be refused with a message, and MUST NOT leave photos or a project behind. The same applies to a file with far more entries than a backup can have, before they are read.

#### Scenario: Interrupted copy
- **WHEN** a user chooses a file of which the end is missing
- **THEN** a message says that the backup is damaged or not complete, and no project is added

#### Scenario: Newer version
- **WHEN** the backup was made by a newer Arciva with another format
- **THEN** a message says to update this one first

#### Scenario: No space
- **WHEN** the server has not enough space to unpack the backup
- **THEN** a message says so before the file is read

#### Scenario: Server is stopped
- **WHEN** the server is stopped while it unpacks a backup
- **THEN** the files left behind are deleted after a day
