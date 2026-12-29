## MODIFIED Requirements

### Requirement: Main navigation
In the full view, projects, library, archive and color profiles SHALL be reachable from each other with one tap and SHALL mark the current page. In Phone mode, Photos, Search and Clean up SHALL take their place, in that order. Compact screens show this navigation at the bottom, or at the side if they are lower than 500 px. Wide screens show it in the header.

A page below one of these places SHALL mark its place. In Phone mode, the backup belongs to Photos, the map and people to Search, and similar photos and the trash to Clean up. In the full view, "This phone" belongs to the library. The devices and the switch from another app belong to the settings, whose button is marked on wide screens. The library SHALL only have pages that show photos: all photos, the map, people and things, similar photos, shared galleries and the trash.

#### Scenario: Phone mode
- **WHEN** a user opens Photos in Phone mode on a phone held upright
- **THEN** the bottom bar shows Photos, Search and Clean up with icons and words, and marks Photos

#### Scenario: Review on a phone held sideways
- **WHEN** a user opens similar photos from Clean up in Phone mode and turns the phone sideways
- **THEN** the navigation moves to the left, Clean up stays marked and the same group stays open

#### Scenario: From the library to the archive on a phone
- **WHEN** a user in the full view taps Archive in the library
- **THEN** the archive opens and is marked as the current page

#### Scenario: Phone in landscape
- **WHEN** the library is opened at 844×390
- **THEN** the navigation is at the left edge and photos use at least 60 % of the height

#### Scenario: Page of the library
- **WHEN** a user in the full view opens the map, the shared galleries or another page of the library
- **THEN** a second row on a wide screen leads to all of them, and on a phone the header leads back to the library

#### Scenario: Page below the projects
- **WHEN** a user opens the list of all collages, books and films
- **THEN** "Projects" is marked, a second row on a wide screen leads back to all projects, and on a phone the header does

#### Scenario: Color profiles on a phone
- **WHEN** a user in the full view opens the color profiles at 360 px width
- **THEN** all four places are in the bar at the bottom with their words, and "Color profiles" is marked

#### Scenario: Unknown address
- **WHEN** a user opens an address that does not exist
- **THEN** a page says so, and leads to the projects and the library
