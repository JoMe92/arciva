# camera-profiles Specification

## Purpose
Which look a RAW photo starts from, and how a user chooses it.

## Requirements

### Requirement: Development with a profile
A RAW photo SHALL be developed with a camera profile, on which all other edits build. Without a choice this SHALL be "Arciva Standard".

#### Scenario: Nothing chosen
- **WHEN** a RAW photo is opened that has no profile
- **THEN** it is shown in "Arciva Standard"

#### Scenario: Profile chosen
- **WHEN** a user chooses another profile
- **THEN** the photo is developed from the RAW file with it, and all other edits stay as they are

#### Scenario: Finished picture
- **WHEN** a JPEG or another finished picture is edited
- **THEN** no profile is offered or applied, and the part "Develop" says in one sentence that there is nothing to develop

#### Scenario: Unknown profile
- **WHEN** the saved profile does not exist
- **THEN** the photo is shown in "Arciva Standard"

### Requirement: Choice of profiles
The editor SHALL show the photo in each profile that it offers, and SHALL name the look that was used in the camera. The pictures SHALL be visible as soon as the part "Develop" of a RAW photo is open. Loading them MUST NOT hold up the photo itself. The names MUST NOT wait until the RAW file is read.

#### Scenario: Looks of the camera
- **WHEN** a user opens the profiles of a photo from a known camera
- **THEN** the looks of this camera are listed, and those of other cameras of the maker only on request

#### Scenario: Look of the camera is known
- **WHEN** the file notes the look that was used
- **THEN** its profile is marked as the one used in the camera, stands right after the standard, and is not chosen by itself

#### Scenario: Next photo
- **WHEN** a user goes on to the next RAW photo
- **THEN** the profiles stay in place until those of that photo are there, and cannot be chosen meanwhile

#### Scenario: Approximate profile
- **WHEN** a profile was made from descriptions or by transferring differences between film simulations from another camera model
- **THEN** it is marked as an approximation

#### Scenario: File cannot be developed
- **WHEN** the RAW file has a format that cannot be read
- **THEN** the tool says so, and the photo can be edited as before

### Requirement: The profile is an edit
The profile SHALL be saved, undone, reset, copied and exported like the other edits.

#### Scenario: A new version of a Fujifilm simulation
- **WHEN** the user chooses a film simulation by name or imports a camera profile by name
- **THEN** the current version is offered, and the camera setting refers to that version

#### Scenario: An edit uses an earlier version
- **WHEN** a saved, copied or restored edit selects an earlier version
- **THEN** the preview and export keep that version's colours
- **AND** the editor shows the selected version with its version number alongside the current choice if the camera is from that maker
- **AND** choosing the current version hides the old one until it is selected again

#### Scenario: An edit was copied from a different maker
- **WHEN** a RAW photo has a known profile outside the catalogue of its camera
- **THEN** the editor shows that profile as selected and keeps its version
- **AND** the other profiles of the source maker stay out of the catalogue

#### Scenario: Export
- **WHEN** a photo with a profile is exported
- **THEN** the exported picture has the look that the editor shows

#### Scenario: Look without a profile
- **WHEN** a look that has no profile is applied
- **THEN** the photo keeps its profile

#### Scenario: Look with a profile
- **WHEN** a look that has a profile is applied to a RAW photo, and taken away again
- **THEN** the profile is set in "Develop" and a message says so, and the profile from before the look comes back. If the user chose another one in between, that one stays

### Requirement: Own profiles and calibrations
The tool SHALL list the finished film profiles of the user beside the built-in ones. Calibrating SHALL be a tool of its own below it, closed at first. A calibration and a white balance from a color chart SHALL be applied before the profile, so that all can be chosen independently. The edits SHALL contain their values.

#### Scenario: Calibration with a look
- **WHEN** a photo has a calibration and the user chooses "Classic Chrome"
- **THEN** it is developed with the calibrated colors in this look

#### Scenario: Copied edits
- **WHEN** the look of a photo is saved or copied to another one
- **THEN** its profile is part of it, but the calibration only if the user chooses it
