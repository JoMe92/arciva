## ADDED Requirements

### Requirement: Empty pages lead on
A page without content SHALL say what it is for and offer the first step, if there is one. It SHALL NOT offer to search or filter.

#### Scenario: New account
- **WHEN** a user without projects opens the start page
- **THEN** it explains what a project is and offers to create one or to import photos

#### Scenario: Import without a project
- **WHEN** a user chooses "Import photos" on the start page and selects files
- **THEN** the import starts and the library is shown

#### Scenario: Empty library
- **WHEN** a user without photos opens the library
- **THEN** the import is offered, and there are no search and filters

#### Scenario: Last photos deleted
- **WHEN** a user moves all photos to the trash
- **THEN** the empty library is shown and the deletion can still be undone
