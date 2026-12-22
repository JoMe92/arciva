## ADDED Requirements

### Requirement: Capture time as noted by the camera
Capture dates SHALL be shown, grouped and filtered as the camera noted them, independent of the time zone of the device.

#### Scenario: Photo taken late in the evening
- **WHEN** a photo taken at 23:30 is viewed in a browser in Berlin
- **THEN** its time is 23:30, and the date filter shows it on the day it was taken

### Requirement: Import time in the time zone of the device
Times at which something happened in Arciva, such as an import, SHALL be shown in the time zone of the device.

#### Scenario: Import after midnight
- **WHEN** a photo is imported at 00:10 in Berlin and viewed there
- **THEN** the import date is this day, 00:10
