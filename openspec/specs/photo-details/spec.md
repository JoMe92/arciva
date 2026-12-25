# photo-details Specification

## Purpose
Define what is shown about a photo, in the words of a photographer instead of those of the server.

## Requirements

### Requirement: Capture data first
The details of a photo SHALL start with capture date, camera, lens and exposure as far as the file contains them. What the user entered about a photo on film SHALL come before the data of the scanner.

#### Scenario: Photo of a camera
- **WHEN** a user opens the details of a photo with EXIF data
- **THEN** capture date, camera, lens, aperture, shutter speed, ISO and focal length are shown in readable form above the data of the file

#### Scenario: Photo without capture data
- **WHEN** the file has no camera data and no capture date
- **THEN** the capture date is "Unknown" and no empty rows for camera, lens and exposure are shown

### Requirement: No internal data
The details of a photo SHALL NOT contain folders, file names, permissions or access times of the storage, or codes of processing steps.

#### Scenario: Photo in the storage
- **WHEN** a client requests the details of a photo
- **THEN** the metadata in the response has no data about the stored file's location

#### Scenario: Problem while importing
- **WHEN** the preview of a photo could not be created
- **THEN** a sentence describes the problem

### Requirement: Adjustments from another project
The details SHALL list the other projects that contain the photo and offer to take over the adjustments from each of them.

#### Scenario: Take over adjustments
- **WHEN** a user chooses "Use adjustments" for another project
- **THEN** the photo gets the adjustments and the crop of that project, and undo restores the previous ones

#### Scenario: Photo in one project
- **WHEN** a photo is only in the open project
- **THEN** no list of projects is shown

### Requirement: Capture time as noted by the camera
Capture dates SHALL be shown, grouped and filtered as the camera noted them, independent of the time zone of the device.

#### Scenario: Photo taken late in the evening
- **WHEN** a photo taken at 23:30 is viewed in a browser in Berlin
- **THEN** its time is 23:30, and the date filter shows it on the day it was taken

### Requirement: Import time in the time zone of the device
Times at which something happened in Arciva, such as an import, SHALL be shown in the time zone of the device.

#### Scenario: Import after midnight
- **WHEN** a photo is imported at 00:10 in Berlin and viewed there
- **THEN** the import date is this day, 00:10

### Requirement: Decisions about a photo in its info
The info SHALL list rating, color label and whether the photo was picked or rejected only if there is one.

#### Scenario: Nothing decided
- **WHEN** a photo has no rating, no color label and was neither picked nor rejected
- **THEN** its info has no rows for them

### Requirement: Description of the photo
The details SHALL show the description of a photo above its data. A long description SHALL be shortened until the user opens it.

#### Scenario: Long description
- **WHEN** a photo has a description of several sentences
- **THEN** its beginning is shown, the capture date stays in sight, and the rest can be opened

### Requirement: Reading waits for nobody

Looking at a photo SHALL NOT change anything in the database, unless something the import could not read is found out then. So it does not wait while an import or a large edit is saved.

#### Scenario: Look at a photo during a large edit

- **WHEN** the user opens a photo with known capture data while something else writes to the database
- **THEN** its details appear at once
