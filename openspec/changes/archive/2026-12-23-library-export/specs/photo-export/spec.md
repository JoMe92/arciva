## ADDED Requirements

### Requirement: Export from the library
Photos of the library SHALL be exported like those of a project, whether or not they belong to one. They SHALL have the edits of the project they were added to last, unless the user leaves the edits out.

#### Scenario: Photo without a project
- **WHEN** a user exports a photo of the library that is in no project
- **THEN** the photo is exported as it was taken

#### Scenario: Edited photo
- **WHEN** a photo has edits in the project it was added to last
- **THEN** the dialog says that it is exported with these edits
- **AND** the user can export it as it was taken instead

#### Scenario: Several photos
- **WHEN** several photos of the library are exported as an archive
- **THEN** the name of the archive starts with "library"

#### Scenario: Photo of another user
- **WHEN** a client asks for the export of a photo that belongs to somebody else
- **THEN** the export is refused

#### Scenario: Database of an earlier version
- **WHEN** Arciva starts with a database in which exports need a project
- **THEN** the database is changed and keeps its exports
