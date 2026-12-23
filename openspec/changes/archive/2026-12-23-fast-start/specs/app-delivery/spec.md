## MODIFIED Requirements

### Requirement: Small first load
The app SHALL load page code on demand, and text responses SHALL be compressed. The code of the opened page and its first data SHALL be requested without waiting for the login check.

#### Scenario: Open the project list
- **WHEN** a user opens the project list
- **THEN** the code of the photo workspace is not part of the initial script

#### Scenario: Open a project link
- **WHEN** a logged in user opens the link of a project
- **THEN** the login check, the code of the workspace and the first photos are requested at the same time

#### Scenario: Not logged in
- **WHEN** a visitor without a session opens the link of a project and logs in
- **THEN** the project is shown

#### Scenario: Quick start
- **WHEN** the app starts within 300 ms
- **THEN** no loading screen flashes up

## ADDED Requirements

### Requirement: Images of the right size
Tiles SHALL load the smallest available image that looks sharp on the screen.

#### Scenario: Covers on a phone
- **WHEN** the start page is opened on a phone with two tiles per row and three pixels per point
- **THEN** the covers are loaded with 512 px
