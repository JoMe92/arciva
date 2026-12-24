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

### Requirement: Photos as phones take them
The system SHALL read HEIC, HEIF, HIF and AVIF photos, upright and with their color profile, and treat them like any other photo. The original SHALL be kept unchanged.

#### Scenario: Photo of an iPhone
- **WHEN** a user imports a HEIC photo that was taken upright
- **THEN** it is shown upright, with the date it was taken, and can be magnified and adjusted

#### Scenario: Export
- **WHEN** a user exports a HEIC photo as a JPEG in full size
- **THEN** the file has all pixels of the original

#### Scenario: Imported before
- **WHEN** a version that reads HEIC starts for the first time
- **THEN** HEIC photos without a picture get one

#### Scenario: Damaged file
- **WHEN** a HEIC file cannot be read
- **THEN** the import of the other photos goes on, and the file is kept with a warning

### Requirement: Choose photos for a project
The import SHALL show each chosen photo once and let the user take photos out before importing them. Folders and drag and drop SHALL only be offered on devices with a mouse. Files that are no photos SHALL be left out.

#### Scenario: On a phone
- **WHEN** a user taps "From this device" and chooses twelve photos in the gallery
- **THEN** the twelve photos are shown and one tap imports them

#### Scenario: Folder with other files
- **WHEN** a user drops a folder with photos and a text file
- **THEN** the photos are shown, and the dialog says that one file was left out

### Requirement: Import in the background
The import SHALL go on while the user looks at photos or opens another page, and SHALL show its progress there. Photos SHALL appear in the project while others are still being uploaded.

#### Scenario: Look at photos meanwhile
- **WHEN** a user imports a hundred photos into a project and opens the library
- **THEN** the import goes on and its progress is shown

#### Scenario: Leave the app
- **WHEN** a user closes the page while photos are being uploaded
- **THEN** the browser asks before leaving

### Requirement: Space for more photos
The settings SHALL show how much of the disk with the photos is used and free, and keep this current while they are open. They SHALL estimate how many more photos fit from the latest photos of the account with their previews, and SHALL NOT give a number if there are none. They SHALL warn when the disk is almost full.

#### Scenario: Before an import
- **WHEN** a user with photos opens the settings
- **THEN** they show the used and the free space, and about how many more photos fit

#### Scenario: No photos yet
- **WHEN** an account without photos opens the settings
- **THEN** they show the used and the free space without a number of photos

#### Scenario: Another account
- **WHEN** two accounts have photos of different sizes
- **THEN** the estimate of each rests only on its own photos

### Requirement: Failed uploads
A photo that cannot be uploaded SHALL NOT stop the others. It SHALL be named with the reason and offered for another try.

#### Scenario: Connection breaks
- **WHEN** the connection breaks for two of ten photos
- **THEN** eight are imported, and one tap uploads the other two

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

### Requirement: Imported photos are processed at once
The processing of an uploaded photo SHALL begin within 0.2 seconds if the worker is idle.

#### Scenario: Single photo
- **WHEN** one photo is uploaded while nothing else is processed
- **THEN** its processing begins within 0.2 seconds

### Requirement: Photos do not wait in vain
A photo that waits for its processing SHALL be processed once a worker runs, however long that takes. While photos of a project wait and no worker runs, the project SHALL say so.

#### Scenario: Worker is not running
- **WHEN** a user opens a project with waiting photos while no worker runs
- **THEN** the project says that photos are not being processed

#### Scenario: Worker starts days later
- **WHEN** photos were imported and the worker starts two days later
- **THEN** all of them are processed without another import

### Requirement: No processing with a wrong image module
The API and the worker SHALL NOT start with a native image module that was built from other sources than the checkout they run from. Waiting photos SHALL stay in the queue instead of failing.

#### Scenario: Module was not built again
- **WHEN** the sources of the native module changed and the worker starts with the old module
- **THEN** it stops with a message that says how to build the module, and no photo is marked as failed
