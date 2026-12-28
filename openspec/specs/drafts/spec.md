# drafts Specification

## Purpose
Define where collages, photo books and films are found, so that users meet them where their photos are.

## Requirements

### Requirement: Drafts belong to their project
A collage, photo book or film that was started in a project SHALL be listed in this project, beside its photos, on phones and on wide screens. From there a user SHALL be able to open it and to start a new one, with the selected photos or with an empty page. A draft SHALL lead back to its project.

#### Scenario: Draft of a project
- **WHEN** a user makes a collage of three photos of a project and opens the project again
- **THEN** the project lists the collage with its first page, and a tap opens it

#### Scenario: Way back
- **WHEN** a user leaves a draft that was started in a project
- **THEN** the project opens, not a list of all drafts

#### Scenario: Nothing selected
- **WHEN** a user chooses "New…" in the list of a project without selected photos
- **THEN** the draft starts with an empty page, and belongs to the project

#### Scenario: Menu of a photo
- **WHEN** a user right-clicks one of three selected photos of a project
- **THEN** the menu offers a new collage, book or film of the three

### Requirement: All drafts in one list
A page below the projects SHALL list the drafts of all projects and those that were started in the library, the newest first, and SHALL say to which project each belongs. The library SHALL NOT have a page for drafts.

#### Scenario: Drafts of two projects
- **WHEN** a user has drafts in two projects
- **THEN** the list shows both, each with the name of its project

#### Scenario: Draft from the library
- **WHEN** a draft was started with photos of the library
- **THEN** it is in the list without a project, and leads back to the list

### Requirement: Own drafts only
The drafts of a project SHALL only be given to the account they belong to.

#### Scenario: Another account
- **WHEN** another account asks for the drafts of a project that is not its own
- **THEN** the answer is an empty list
