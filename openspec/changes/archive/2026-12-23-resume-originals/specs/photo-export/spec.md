## MODIFIED Requirements

### Requirement: Download all originals
The application SHALL offer all originals of the library, except those in the trash, as one ZIP archive with a folder for each day the photos were taken. The archive SHALL be written while it is sent, without a copy on the server or in the memory of the browser, and its size SHALL be known from the start. An interrupted download SHALL continue where it stopped, as long as the photos are the same.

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

#### Scenario: Interrupted download
- **WHEN** the connection breaks after half of the archive and the user continues the download
- **THEN** the server sends only the other half, and the archive is complete and valid

#### Scenario: Photos changed in the meantime
- **WHEN** a photo was imported or deleted before the download continues
- **THEN** the server sends the new archive from its start
