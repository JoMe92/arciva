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
