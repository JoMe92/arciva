## RENAMED Requirements

- FROM: `### Requirement: Image Hub on compact screens`
- TO: `### Requirement: Library on compact screens`

## MODIFIED Requirements

### Requirement: Library on compact screens
The library SHALL show photos in the full width of a compact screen.

#### Scenario: Browse on a phone
- **WHEN** a user opens the library at 390 px width
- **THEN** photos use the full content width in at least three columns

#### Scenario: Choose a project or date on a phone
- **WHEN** a user switches the source to projects or dates at 390 px width
- **THEN** the source is chosen from a collapsible control

## ADDED Requirements

### Requirement: Main navigation
Projects, library and archive SHALL be reachable from each other with one tap and SHALL mark the current page. Compact screens show this navigation at the bottom, wide screens in the header.

#### Scenario: From the library to the archive on a phone
- **WHEN** a user taps Archive in the library
- **THEN** the archive opens and is marked as the current page
