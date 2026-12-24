## ADDED Requirements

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
