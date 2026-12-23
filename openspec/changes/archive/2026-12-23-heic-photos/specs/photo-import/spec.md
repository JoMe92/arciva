## ADDED Requirements

### Requirement: Photos as phones take them
The system SHALL read HEIC, HEIF, HIF and AVIF photos, upright and with their color profile, and treat them like any other photo. The original SHALL be kept unchanged.

#### Scenario: Photo of an iPhone
- **WHEN** a user imports a HEIC photo that was taken upright
- **THEN** it is shown upright, with the date it was taken, and can be magnified and adjusted

#### Scenario: Export
- **WHEN** a user exports a HEIC photo as a JPEG in full size
- **THEN** the file has all pixels of the original

#### Scenario: Imported before
- **WHEN** a version that reads HEIC starts for the first time
- **THEN** HEIC photos without a picture get one

#### Scenario: Damaged file
- **WHEN** a HEIC file cannot be read
- **THEN** the import of the other photos goes on, and the file is kept with a warning
