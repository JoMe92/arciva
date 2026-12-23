# photo-export Specification

## Purpose
Exports that match what the user sees in the editor.

## Requirements

### Requirement: Exports contain the edits
An exported photo SHALL contain the edits saved for it in the exported project.

#### Scenario: Edited photo
- **WHEN** a photo with a 1:1 crop and raised exposure is exported
- **THEN** the exported file is square and brighter than the original

#### Scenario: Unedited photo
- **WHEN** a photo without edits is exported at original size
- **THEN** its dimensions equal the original

#### Scenario: Resized export
- **WHEN** a long edge of 1600 px is chosen
- **THEN** the long edge of the finished, cropped photo is 1600 px

#### Scenario: Social media image
- **WHEN** a user creates a social media image from an edited photo
- **THEN** the image shows the edited photo

### Requirement: Valid export files
An exported file SHALL match its file type. A photo that cannot be rendered SHALL fail the job and name the photo.

#### Scenario: RAW without paired JPEG
- **WHEN** a RAW photo without a paired JPEG is exported as JPEG
- **THEN** the archive contains a developed JPEG

#### Scenario: Broken source
- **WHEN** a source file is damaged
- **THEN** the job fails and its message contains the file name

### Requirement: Edits are stored completely
Saving edits SHALL keep every adjustment the editor offers, including flips.

#### Scenario: Flip
- **WHEN** a user flips a photo and reloads the project
- **THEN** the photo is still flipped

### Requirement: Exports keep capture data
An exported photo SHALL contain the capture time, camera, lens and exposure values, and the copyright, title, description and keywords of its original.

#### Scenario: Edited photo
- **WHEN** a rotated photo with capture time and copyright is exported as JPEG
- **THEN** the file contains both, and is shown upright

### Requirement: Location only on request
An exported photo SHALL contain the place where it was taken only if the user chose this for the export.

#### Scenario: Default
- **WHEN** a photo with GPS data is exported without further choices
- **THEN** the file contains no GPS data

#### Scenario: Copied file
- **WHEN** an unedited TIFF with GPS data is exported as TIFF without choosing the location
- **THEN** the file contains no GPS data

#### Scenario: Chosen
- **WHEN** a user chooses "Include location"
- **THEN** the file contains the GPS data of the original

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

### Requirement: Fast exports
Exported photos SHALL be encoded by native code, with the color profile of the original and full color resolution. Transparency SHALL be kept in PNG and TIFF and shown in white in JPEG.

#### Scenario: Large PNG
- **WHEN** a 24 MP photo is exported as PNG on a Raspberry Pi 5
- **THEN** the file is written in less than 2 seconds

#### Scenario: Transparent photo as JPEG
- **WHEN** a transparent PNG is exported as JPEG
- **THEN** the transparent areas are white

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
