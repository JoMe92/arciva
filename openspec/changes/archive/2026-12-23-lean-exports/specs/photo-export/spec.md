## ADDED Requirements

### Requirement: Download all originals
The application SHALL offer all originals of the library, except those in the trash, as one ZIP archive with a folder for each day the photos were taken. The archive SHALL be written while it is sent, without a copy on the server or in the memory of the browser, and its size SHALL be known from the start.

#### Scenario: Photo without a project
- **WHEN** a user downloads all originals and one photo is in no project
- **THEN** the archive contains this photo

#### Scenario: Same name twice
- **WHEN** two photos of a day have the same file name
- **THEN** the archive contains both under different names

#### Scenario: Missing original
- **WHEN** the file of an original is missing on the server
- **THEN** the archive contains the others and a list of the missing ones

#### Scenario: Progress
- **WHEN** a user downloads all originals
- **THEN** the browser shows how much of the archive has arrived

### Requirement: Cancelled exports stop
Cancelling an export SHALL stop its work on the server and remove its files.

#### Scenario: Cancel
- **WHEN** a user cancels an export of 100 photos after the third
- **THEN** the server renders no further photos beyond those already begun

### Requirement: Social media image on phones
On phones, the preview, all formats, the background and the button of the social media image SHALL be visible without scrolling, in portrait and in landscape. If the device can share files, a touch device SHALL offer the share sheet.

#### Scenario: Small phone
- **WHEN** a user opens the social media image on a phone with 360×640
- **THEN** the preview, the formats, the background and "Share or save" are visible
