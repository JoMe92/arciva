## ADDED Requirements

### Requirement: From the library to a project
The library SHALL add selected photos, and an open photo, to an existing or a new project without leaving the library.

#### Scenario: Selected photos
- **WHEN** a user selects photos, chooses "Add to project" and picks a project
- **THEN** the photos are in the project, and a message names it and leads to it

#### Scenario: New project
- **WHEN** a user enters the name of a new project instead
- **THEN** the project is created with the photos

#### Scenario: Open photo
- **WHEN** a user adds the open photo to a project
- **THEN** the project appears below the photo

#### Scenario: Already in the project
- **WHEN** a project contains all of the photos
- **THEN** it cannot be picked and says so

#### Scenario: Ratings and edits
- **WHEN** a photo is in another project and the user keeps ratings and edits
- **THEN** it has the rating and the edits of the project it was added to last

#### Scenario: Many photos
- **WHEN** 500 photos are added to a project on a Raspberry Pi 5
- **THEN** the server needs less than one second
