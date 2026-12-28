## MODIFIED Requirements

### Requirement: Main navigation
Projects, library, archive and color profiles SHALL be reachable from each other with one tap and SHALL mark the current page. Compact screens show this navigation at the bottom, or at the side if they are lower than 500 px. Wide screens show it in the header.

A page below one of these places SHALL mark its place. The library SHALL only have pages that show photos: all photos, the map, people and things, similar photos, shared galleries and the trash.

#### Scenario: From the library to the archive on a phone
- **WHEN** a user taps Archive in the library
- **THEN** the archive opens and is marked as the current page

#### Scenario: Phone in landscape
- **WHEN** the library is opened at 844×390
- **THEN** the navigation is at the left edge and photos use at least 60 % of the height

#### Scenario: Page of the library
- **WHEN** a user opens the map, the shared galleries or another page of the library
- **THEN** a second row on a wide screen leads to all of them, and on a phone the header leads back to the library

#### Scenario: Page below the projects
- **WHEN** a user opens the list of all collages, books and films
- **THEN** "Projects" is marked, a second row on a wide screen leads back to all projects, and on a phone the header does

#### Scenario: Color profiles on a phone
- **WHEN** a user opens the color profiles at 360 px width
- **THEN** all four places are in the bar at the bottom with their words, and "Color profiles" is marked

#### Scenario: Unknown address
- **WHEN** a user opens an address that does not exist
- **THEN** a page says so, and leads to the projects and the library
