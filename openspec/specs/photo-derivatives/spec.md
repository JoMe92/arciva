# photo-derivatives Specification

## Purpose
Thumbnails and previews that look sharp on every screen and load from the browser cache.

## Requirements

### Requirement: Sharp detail view
The system SHALL provide a preview with a long edge of up to 2048 px for every imported photo, and the detail view SHALL show it.

#### Scenario: Open a JPEG
- **WHEN** a user opens an imported 24 MP JPEG
- **THEN** the detail view shows a 2048 px preview instead of the grid thumbnail

#### Scenario: Preview still loading
- **WHEN** the preview has not arrived yet
- **THEN** the thumbnail is shown in its place at the same position and size

#### Scenario: Photo imported before this change
- **WHEN** a photo has no 2048 px preview
- **THEN** the largest existing derivative is served and the preview is created in the background

### Requirement: Cacheable image files
Versioned image URLs SHALL be cacheable without revalidation. Unversioned URLs SHALL support revalidation.

#### Scenario: Reopen a project
- **WHEN** a user opens a project again
- **THEN** its thumbnails are loaded from the browser cache

#### Scenario: Unchanged file
- **WHEN** a client sends the known ETag for an unversioned image URL
- **THEN** the server answers 304 without a body

### Requirement: Colour fidelity
Derivatives SHALL keep the colour profile of the source and SHALL be upright.

#### Scenario: Rotated phone photo
- **WHEN** a photo carries an EXIF orientation and a Display P3 profile
- **THEN** its derivatives are upright and contain the profile
