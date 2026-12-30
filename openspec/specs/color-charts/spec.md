# color-charts Specification

## Purpose
Exact colors of a camera, and the colors of a film, from photos of a color chart.

## Requirements

### Requirement: Find a color chart
The system SHALL find a ColorChecker Classic, also the one in a Passport, in a photo when the user asks for it, however it is turned. The user SHALL be able to set and correct its four corners. A grid with other colors MUST NOT be accepted as this chart. Imports SHALL NOT search for charts.

#### Scenario: Found
- **WHEN** a photo shows the chart
- **THEN** each of its 24 patches is marked in the photo

#### Scenario: Nothing found
- **WHEN** no chart is found
- **THEN** the user can look for a small one or mark it, with a pointer or with the keyboard

#### Scenario: Another chart
- **WHEN** a photo shows a chart with the same grid and other colors
- **THEN** it is refused with a message

### Requirement: Judge the photo of the chart
The system SHALL show each patch as it should be and as it is, and say in words how good the result is. It SHALL name clipped and covered patches, uneven light, reflections and charts that are too small or too dark, and say what helps. Clipped and covered patches MUST NOT be used.

#### Scenario: Too bright
- **WHEN** light patches reach the limit of the sensor
- **THEN** they are marked and left out, and the message asks for a darker photo

### Requirement: Calibrate a camera
The system SHALL calculate a calibration from a RAW photo of the chart, for one or several kinds of light. Gray SHALL stay gray. Between two lights, it SHALL be mixed by the color temperature of the photo. A finished picture SHALL NOT calibrate a camera.

#### Scenario: Second light
- **WHEN** a user reads a chart in lamp light, and there is a calibration of this camera in daylight
- **THEN** the light can be added to it

#### Scenario: Other camera
- **WHEN** a user opens a photo of another camera
- **THEN** the calibration is not offered for it

### Requirement: Applied by the user only
Calibrations, white balances and profiles SHALL only change photos to which the user applies them: the open photo, the selected RAW photos, or all RAW photos of this camera in the project. One step SHALL undo it.

#### Scenario: Saved for later
- **WHEN** a calibration is saved for one photo
- **THEN** all other photos of this camera, also new ones, look as before

#### Scenario: Changed or deleted later
- **WHEN** a calibration or profile is changed or deleted
- **THEN** photos that use it keep their colors

### Requirement: White balance from the chart
Users SHALL be able to take the white balance from the gray patches, independently of the calibration, and to remove it again.

#### Scenario: A series
- **WHEN** a user applies only the white balance to 40 selected photos
- **THEN** all of them have it, and their camera is not calibrated

### Requirement: Profile a film
The system SHALL calculate a profile from photos of the chart in the same light, by the camera and on film. It SHALL find the true exposure of each picture, and say that several exposures are better if there are fewer than three. Every step SHALL be saved, so that it can be continued another day.

#### Scenario: One exposure has both photos
- **WHEN** both photos of an exposure are chosen
- **THEN** the profile is calculated and compared with the film, and appears in the tool "Profile" of RAW photos

#### Scenario: Negatives
- **WHEN** the scan of a negative was developed (see `film-studio`)
- **THEN** the chart is read in the developed picture

#### Scenario: Two finished pictures
- **WHEN** a profile is made without RAW photos
- **THEN** it can become a lookup table, but is not offered for RAW photos

#### Scenario: Protect measured pairs and use the saved result
- **WHEN** a user removes a measured exposure, retries a failed calculation or makes a lookup table
- **THEN** removal requires confirmation, retry reuses the chosen charts and a lookup table requires a successfully saved result

#### Scenario: An unavailable source is distinct from lost measurements
- **WHEN** a saved chart has a photo reference but loading its filename is slow or fails
- **THEN** the slot shows the pending read or offers to retry that photo and retains its saved colours without claiming the original is gone

### Requirement: Own profiles
Calibrations and film profiles SHALL belong to one account, and MUST NOT be visible to others. Users SHALL be able to rename and delete them.

#### Scenario: Another account
- **WHEN** another account asks for a profile, or for a chart in a photo that it does not have
- **THEN** the answer is that it does not exist

### Requirement: Files for other programs
Users SHALL be able to download calibrations as DNG camera profiles (`.dcp`), and film profiles as lookup tables (`.cube`), for finished pictures and for ACEScct video.

#### Scenario: Calibration
- **WHEN** a user downloads a calibration with two lights
- **THEN** the file contains both

### Requirement: A place for the profiles
Calibrations, film profiles and lookup tables SHALL be on one page that is a place of the main navigation, not a page of the library. Calibrations SHALL be listed by camera. A user SHALL be able to calibrate a camera from this page with a RAW photo of the library, without a project. This SHALL save the calibration and SHALL NOT change a photo.

#### Scenario: Two cameras
- **WHEN** a user has calibrations of two cameras
- **THEN** each camera is a heading with its calibrations below it

#### Scenario: Calibrate from the page
- **WHEN** a user chooses "Calibrate a camera…", chooses a RAW photo of a chart and saves
- **THEN** the calibration is listed below its camera, and no photo has changed

#### Scenario: No calibration yet
- **WHEN** a user without calibrations opens the page
- **THEN** it says what is needed for one, and offers to begin
