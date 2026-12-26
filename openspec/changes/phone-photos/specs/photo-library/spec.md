## ADDED Requirements

### Requirement: Filter by origin and kind
The library, the map, smart albums, the photos of a project and every search SHALL be able to leave out phone photos, to show only them, and to filter them by their kind. The filter SHALL be named above the photos like the others.

#### Scenario: Without phone photos
- **WHEN** a user chooses "Without phone photos" and searches for "Hochzeit"
- **THEN** only photos that did not come from the backup of a phone are found, and the row above them names the filter

#### Scenario: Smart album
- **WHEN** a user saves the filter as an album, and the backup sends new photos
- **THEN** the album does not show them

#### Scenario: Only documents
- **WHEN** a user filters by the kind document
- **THEN** the photographed documents of the phone are shown
