## ADDED Requirements

### Requirement: Export by purpose
The export SHALL offer the purposes "To share" (JPEG, long edge 2048 px), "Full size" (JPEG) and "To edit further" (TIFF), and the presets of the user. It SHALL start with the choice of the last export. All single settings SHALL be available in a section that is closed at first.

#### Scenario: Small phone
- **WHEN** a user opens the export on a phone with 360×640
- **THEN** all purposes and the export button are visible without scrolling

#### Scenario: Next export
- **WHEN** a user has exported "To share" and opens the export again
- **THEN** "To share" is chosen

#### Scenario: Location is not remembered
- **WHEN** a user has exported with location and opens the export again
- **THEN** the location is not included

#### Scenario: Single setting
- **WHEN** a user changes the JPEG quality
- **THEN** the export uses it and shows "Own settings" as the choice

#### Scenario: Own preset
- **WHEN** a user saves the settings as a preset
- **THEN** the preset is offered next to the purposes and can be deleted

## MODIFIED Requirements

### Requirement: One photo is delivered as an image
An export of one photo without a contact sheet SHALL be delivered as the image file. On touch devices that can share files, up to ten photos without a contact sheet SHALL be delivered as image files too. Every other export SHALL be delivered as a ZIP archive.

#### Scenario: One photo
- **WHEN** one photo is exported as JPEG without a contact sheet
- **THEN** the download is a JPEG file with the media type of a JPEG

#### Scenario: One photo with contact sheet
- **WHEN** one photo is exported with a contact sheet
- **THEN** the download is a ZIP archive with both files

#### Scenario: Three photos on a phone
- **WHEN** three photos are exported on a phone whose browser can share files
- **THEN** the share sheet gets three images

### Requirement: Share an exported photo
After an export as image files, the dialog SHALL offer the share sheet of the device if the device can share these files. On touch devices, nothing SHALL be downloaded until the user chooses the download.

#### Scenario: Phone
- **WHEN** one JPEG has been exported on a phone whose browser can share files
- **THEN** the dialog offers "Share or save to photos" and has not downloaded the file yet

#### Scenario: Desktop
- **WHEN** one JPEG has been exported on a computer with a mouse
- **THEN** the file is downloaded at once

#### Scenario: Not supported
- **WHEN** the browser cannot share the file
- **THEN** the file is downloaded at once and only the download is offered
