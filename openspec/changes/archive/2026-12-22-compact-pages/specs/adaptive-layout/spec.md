## ADDED Requirements

### Requirement: Project tiles on compact screens
On compact screens, the start page and the archive SHALL show projects as tiles of equal cover height with at least two tiles per row. A tap anywhere on a tile except its menu SHALL open the project.

#### Scenario: Start page on a phone
- **WHEN** a user with six projects opens the start page at 390×844
- **THEN** at least four projects are visible without scrolling

#### Scenario: Project without photos
- **WHEN** a project has no photos
- **THEN** its tile is as high as the others and shows "0 photos"

### Requirement: Controls leave room for content
On screens lower than 500 px, controls above the content SHALL take one row, and the login form SHALL be fully visible.

#### Scenario: Library in landscape
- **WHEN** the library is opened at 844×390
- **THEN** source, search and filters are in one row

#### Scenario: Login in landscape
- **WHEN** the login page is opened at 844×390
- **THEN** both fields, "Log in" and "Create one" are visible without scrolling
