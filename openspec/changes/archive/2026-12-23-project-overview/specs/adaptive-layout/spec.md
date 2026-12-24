## RENAMED Requirements

- FROM: `### Requirement: Project tiles on compact screens`
- TO: `### Requirement: Project tiles`

## MODIFIED Requirements

### Requirement: Project tiles
The start page and the archive SHALL show projects as tiles of equal cover height, with the number of photos and always in the same order and size, and with at least two tiles per row. A tap anywhere on a tile except its menu SHALL open the project.

#### Scenario: Start page on a phone
- **WHEN** a user with six projects opens the start page at 390×844
- **THEN** at least four projects are visible without scrolling

#### Scenario: Start page on a desktop
- **WHEN** a user with twelve projects opens the start page at 1440×900
- **THEN** at least ten projects are visible without scrolling

#### Scenario: Come back
- **WHEN** a user opens the start page again
- **THEN** every project is where it was before

#### Scenario: Project without photos
- **WHEN** a project has no photos
- **THEN** its tile is as high as the others and shows "0 photos"
