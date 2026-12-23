# photo-dates Specification

## Purpose
Define how a user corrects when photos were taken, and what the corrected date affects.

## Requirements

### Requirement: Correct the capture date
A user SHALL be able to set the capture date and time of one or many own photos. The date counts for the order, the groups, the filters and the search everywhere. The original file MUST NOT change.

#### Scenario: Photo without a date
- **WHEN** a user taps the unknown capture date in the details and chooses a day
- **THEN** the details show it, and library and project list the photo under this day

#### Scenario: Many scans
- **WHEN** a user selects 40 photos and sets one date
- **THEN** all of them have it, and one undo restores the previous dates

#### Scenario: Restart
- **WHEN** the application restarts or is updated, or processes the photo again, after a correction
- **THEN** the corrected date stays

#### Scenario: Photo of somebody else
- **WHEN** a request contains a photo of another account
- **THEN** this photo is not changed

### Requirement: Move by a time span
A user SHALL be able to move the capture dates of photos earlier or later by days, hours and minutes. Photos without a capture date stay as they are, and the user is told how many.

#### Scenario: Camera with a wrong clock
- **WHEN** the clock was one hour behind and the user moves the photos one hour later
- **THEN** each photo is one hour later, and their distances stay the same

### Requirement: Date of the file
A user SHALL be able to return to the date that is stored in the file.

#### Scenario: Correction was wrong
- **WHEN** a user chooses the date of the file
- **THEN** the photo has the date of the camera again, or none if the file has none

### Requirement: Pairs stay together
A JPEG and a RAW file of the same shot SHALL get the same change, in every project that pairs them.

#### Scenario: Stacked pair
- **WHEN** the date of a stacked pair is set
- **THEN** both files have it
