## ADDED Requirements

### Requirement: The photo stays visible
On compact screens, "Edit" and "Info" SHALL show the photo that they are about, in the same place, together with its position in the header.

#### Scenario: Data of the next photo
- **WHEN** a user swipes over the photo in "Info"
- **THEN** the next photo and its data are shown

#### Scenario: From Info to Edit
- **WHEN** a user changes from "Info" to "Edit"
- **THEN** the photo keeps its place and size

#### Scenario: Header
- **WHEN** "Edit" or "Info" is open for the fourth of 23 photos
- **THEN** the header shows "4 of 23" and no filters
