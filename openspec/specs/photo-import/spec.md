# photo-import Specification

## Purpose
Fast imports that keep every photo and only merge exact duplicates.

## Requirements

### Requirement: Single decode import
The import SHALL derive size, fingerprint and all derivatives from one decode in native code.

#### Scenario: Import a photo
- **WHEN** a photo is imported
- **THEN** its size, fingerprint, thumbnails and preview are stored

### Requirement: No loss of similar photos
Two photos SHALL only be merged when their files or their decoded pixels are identical.

#### Scenario: Burst
- **WHEN** two nearly identical shots are imported
- **THEN** both are kept

#### Scenario: Same photo with different metadata
- **WHEN** a copy that differs only in metadata is imported
- **THEN** it is recognised as a duplicate

### Requirement: Same photo in several accounts
Every account SHALL be able to import a photo regardless of the photos of other accounts. Files of one account MUST NOT be shared with another account.

#### Scenario: Second account
- **WHEN** an account imports a photo that another account already has
- **THEN** the import finishes, and both accounts have their own files

#### Scenario: Repeated import
- **WHEN** the second account imports the same photo again
- **THEN** it is recognised as a duplicate of its own photo

### Requirement: Import where the photos are shown
On phones, the photo grid of a project SHALL offer the import without changing the tab or scrolling.

#### Scenario: Import into a project
- **WHEN** a user opens a project on a phone
- **THEN** an import button is visible above the photos

### Requirement: Receive photos from other apps
The installed app SHALL accept photos shared from other apps and SHALL ask for their destination before importing them.

#### Scenario: Into a project
- **WHEN** a user shares three photos from the gallery and chooses a project
- **THEN** they are imported into this project and the project opens

#### Scenario: New project
- **WHEN** a user enters a name for a new project
- **THEN** the project is created and receives the photos

#### Scenario: Not signed in
- **WHEN** photos are shared while the user is signed out
- **THEN** they are offered for import after signing in

#### Scenario: Upload fails
- **WHEN** the connection breaks during the import
- **THEN** the photos that are missing stay on the page and can be tried again

### Requirement: Capture date from the camera
The capture date SHALL be the time at which the camera took the photo. The time of the last change SHALL only be used if the file has no other date.

#### Scenario: Edited later
- **WHEN** a photo taken in 2020 and changed in 2024 is imported
- **THEN** its capture date is in 2020

#### Scenario: Imported before
- **WHEN** a photo was imported with the date of its last change and the worker starts
- **THEN** its capture date is corrected
