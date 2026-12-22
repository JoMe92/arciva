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
