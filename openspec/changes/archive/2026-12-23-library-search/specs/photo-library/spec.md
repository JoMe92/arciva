## ADDED Requirements

### Requirement: Search what is known about a photo
The search SHALL cover file name, project name, project tags, camera, lens, keywords, title, description and date of a photo. With several words, a photo SHALL match each of them.

#### Scenario: Camera and month
- **WHEN** a user searches for "fujifilm may 2024"
- **THEN** only photos taken with a Fujifilm camera in May 2024 are shown

#### Scenario: Project and file name
- **WHEN** a user searches for a word of a project name and a part of a file name
- **THEN** the photos of that project with this file name are shown

#### Scenario: Photos imported before
- **WHEN** a version with this search starts with an older database
- **THEN** the photos already imported can be found by camera and lens

### Requirement: Filter by camera and lens
The filters SHALL offer the cameras and lenses of the photos in the library with the number of photos, and SHALL leave out a choice that the library has no values for.

#### Scenario: One camera
- **WHEN** a user chooses a camera
- **THEN** only photos taken with it are shown

#### Scenario: No metadata
- **WHEN** no photo in the library names a camera
- **THEN** the filters have no choice of cameras

#### Scenario: From the filters to the photos
- **WHEN** a user has chosen filters on a phone, upright or sideways
- **THEN** a button on the screen names the number of photos and closes the filters
