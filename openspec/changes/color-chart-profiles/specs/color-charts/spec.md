## ADDED Requirements

### Requirement: Find a color chart
The system SHALL find a ColorChecker Classic, also the one in a Passport, in an open RAW photo when the user asks for it, however it is turned. The user SHALL be able to set and correct its four corners. A grid with other colors MUST NOT be accepted as this chart. Imports SHALL NOT search for charts.

#### Scenario: Open Passport
- **WHEN** a photo shows an open Passport with both sides
- **THEN** the frame lies on the side with the 24 classic patches, in the right direction

#### Scenario: Nothing found
- **WHEN** no chart is found
- **THEN** the user can search closer or drag four corners onto the chart

#### Scenario: Another chart
- **WHEN** a photo shows a chart with the same grid and other colors
- **THEN** it is refused with a message, and no calibration is made of it

### Requirement: Judge the photo of the chart
The system SHALL show each patch as measured and as it should be, with the difference. It SHALL name clipped patches, uneven light, reflections and charts that are too small, and say what to do. A calibration MUST NOT be calculated from clipped patches.

#### Scenario: Too bright
- **WHEN** light patches reach the limit of the sensor
- **THEN** they are marked and left out, and the message asks for a darker photo

### Requirement: Calibrate a camera
The system SHALL calculate a calibration from the chart, for one or several kinds of light, and store it for the camera. Gray SHALL stay gray. It SHALL only change photos to which the user applies it. Between daylight and halogen light it SHALL be mixed by the color temperature of the photo.

#### Scenario: Two lights
- **WHEN** a calibration has charts in daylight and halogen light, and a photo was taken in between
- **THEN** the photo is developed with a mixture of both

#### Scenario: Created, but not applied
- **WHEN** a user saves a calibration and does not apply it
- **THEN** all photos of this camera, also new ones, look as before

#### Scenario: Another camera
- **WHEN** a calibration is applied to photos of several cameras
- **THEN** only photos of its camera get it, and the message says how many were left out

### Requirement: White balance from the chart
Users SHALL be able to take the white balance from the gray patches and use it for other photos, independently of the calibration.

#### Scenario: A series
- **WHEN** a user takes the white balance from the chart for 40 selected photos
- **THEN** all of them have it, and one step undoes it

### Requirement: Profile a film
The system SHALL calculate a profile from photos of the chart on film and digital photos of it in the same light. It SHALL ask for five exposures, find the true exposure of each, and warn if there are fewer. Each light SHALL have its own profile. The work SHALL be kept, so that it can be continued when the film is developed.

#### Scenario: Inexact shutter
- **WHEN** the exposures of an old camera are wrong by a quarter of a stop
- **THEN** the profile has the colors of the film and not the errors of the shutter

#### Scenario: Only one exposure
- **WHEN** there is only one pair of photos
- **THEN** the user is told that brightness and contrast of the profile are a guess

### Requirement: Own profiles
Calibrations and profiles SHALL belong to one account and MUST NOT be visible or usable for others. A saved one SHALL never change. If it is deleted, photos that use it SHALL keep their look.

#### Scenario: Second account with the same photo
- **WHEN** another account has the same photo and asks for its preview with this profile
- **THEN** the answer is that the profile does not exist

#### Scenario: Calculate again
- **WHEN** a user calculates a calibration again
- **THEN** a new one is made, and finished photos stay as they are

### Requirement: Files for other programs
Users SHALL be able to save film profiles as a lookup table and calibrations as a DNG camera profile. The name and the description of a table SHALL say which colors it expects.

#### Scenario: Table for finished pictures
- **WHEN** a user saves a film profile for sRGB pictures
- **THEN** it is marked as an approximation
