## ADDED Requirements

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
