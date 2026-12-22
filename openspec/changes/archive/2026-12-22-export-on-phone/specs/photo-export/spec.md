## ADDED Requirements

### Requirement: One photo is delivered as an image
An export of one photo without a contact sheet SHALL be delivered as the image file. Every other export SHALL be delivered as a ZIP archive.

#### Scenario: One photo
- **WHEN** one photo is exported as JPEG without a contact sheet
- **THEN** the download is a JPEG file with the media type of a JPEG

#### Scenario: One photo with contact sheet
- **WHEN** one photo is exported with a contact sheet
- **THEN** the download is a ZIP archive with both files

### Requirement: Share an exported photo
After the export of one photo, the dialog SHALL offer the share sheet of the device if the device can share this file.

#### Scenario: Phone
- **WHEN** one JPEG has been exported on a phone whose browser can share files
- **THEN** the dialog offers "Share or save to photos"

#### Scenario: Not supported
- **WHEN** the browser cannot share the file
- **THEN** only the download is offered
