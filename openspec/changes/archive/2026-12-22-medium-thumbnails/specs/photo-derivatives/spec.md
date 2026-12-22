## ADDED Requirements

### Requirement: Fitting grid images
The system SHALL provide grid images with a long edge of 256, 512 and 1024 px for every photo, and grids and project covers SHALL load the smallest one that looks sharp on the screen.

#### Scenario: Phone
- **WHEN** a project is opened on a phone with three pixels per CSS pixel
- **THEN** its tiles load the 512 px images

#### Scenario: Photo imported before this change
- **WHEN** a photo has no 512 px image
- **THEN** the other sizes are offered and the missing one is created in the background from the existing preview

#### Scenario: Cover of a project
- **WHEN** a cover is shown 435 px wide on a screen with one pixel per CSS pixel
- **THEN** the 512 px image is loaded instead of enlarging the 256 px one
