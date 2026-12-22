## ADDED Requirements

### Requirement: Fast exports
Exported photos SHALL be encoded by native code, with the color profile of the original and full color resolution. Transparency SHALL be kept in PNG and TIFF and shown in white in JPEG.

#### Scenario: Large PNG
- **WHEN** a 24 MP photo is exported as PNG on a Raspberry Pi 5
- **THEN** the file is written in less than 2 seconds

#### Scenario: Transparent photo as JPEG
- **WHEN** a transparent PNG is exported as JPEG
- **THEN** the transparent areas are white
