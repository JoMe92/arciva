# photo-library Specification

## Purpose
The library shows every photo of a user in one place, independent of projects, and leads from a photo to its projects.

## Requirements

### Requirement: All photos in one place
The library SHALL show every imported photo of the user, independent of projects, and SHALL open with all photos, newest first.

#### Scenario: Open the library
- **WHEN** a user with photos in two projects opens the library
- **THEN** the photos of both projects are shown and the count covers all of them

#### Scenario: Photo without a project
- **WHEN** a photo is imported directly into the library
- **THEN** it appears in the library

#### Scenario: Slow processing
- **WHEN** the server needs a long time to process an imported photo
- **THEN** the open library shows the photo as soon as it is ready

#### Scenario: Photo in several projects
- **WHEN** a photo belongs to two projects
- **THEN** it appears once

#### Scenario: RAW and JPEG of one shot
- **WHEN** a project pairs the RAW and JPEG file of a shot
- **THEN** the library shows them as one tile

#### Scenario: Archived project
- **WHEN** a project is archived
- **THEN** its photos stay in the library

### Requirement: Narrow down the library
The library SHALL offer projects, dates, a search and filters to narrow down the photos.

#### Scenario: Year
- **WHEN** a user chooses a year
- **THEN** all photos of that year are shown without choosing a month or day

#### Scenario: Type
- **WHEN** a user filters by RAW
- **THEN** only RAW photos are shown

#### Scenario: Search
- **WHEN** a user searches for a project name
- **THEN** the photos of that project are shown

### Requirement: Open a photo from the library
A photo in the library SHALL open in a large view that names its projects and leads to them.

#### Scenario: Go to the project
- **WHEN** a user opens a photo and chooses its project
- **THEN** the project opens

#### Scenario: Back on a phone
- **WHEN** a user uses the back gesture in the large view
- **THEN** the library is shown at the same position

### Requirement: Add library photos to a project
When a user adds photos from the library to a project, the library SHALL offer every photo that the project does not contain yet.

#### Scenario: Photo already in the project
- **WHEN** the project contains a photo
- **THEN** the photo is marked as added and cannot be selected

#### Scenario: Half of a pair is missing
- **WHEN** the project contains only the RAW or only the JPEG file of a pair
- **THEN** the pair can be selected and only the missing file is added

### Requirement: Projects of any size
A project SHALL show all of its photos, regardless of their number.

#### Scenario: More than 1,000 photos
- **WHEN** a user opens a project with 5,000 photos
- **THEN** all 5,000 are in the grid, in the date filter and in the total

### Requirement: Response time with many photos
Listing photos SHALL use indexes and SHALL NOT read data that the list does not show.

#### Scenario: Library with 5,000 photos on a Raspberry Pi 5
- **WHEN** a client requests the first page of the library
- **THEN** the server answers within 200 ms

#### Scenario: Update of an existing installation
- **WHEN** a version with a new index starts with an older database
- **THEN** the index is created and no data changes
