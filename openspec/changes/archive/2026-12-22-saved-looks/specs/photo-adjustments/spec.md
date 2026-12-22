## ADDED Requirements

### Requirement: Looks
A user SHALL be able to save the edits of a photo as a named look, apply it to photos of any project and delete it. Looks belong to the user and MUST NOT be visible to others. Crop and geometry are not part of a look. Built-in looks SHALL be offered as well and cannot be deleted.

#### Scenario: Save
- **WHEN** a user saves the edits of a cropped photo as "Evening"
- **THEN** "Evening" is offered for the photos of all projects of this user, and does not contain the crop

#### Scenario: Same name
- **WHEN** a user saves a look under a name that one of their looks has
- **THEN** that look is replaced

#### Scenario: Apply
- **WHEN** a user taps a look
- **THEN** the photo has exactly the edits of the look, keeps its own crop and geometry, and one undo brings the earlier edits back

#### Scenario: Apply to a selection
- **WHEN** several photos are selected, "Batch" is on and a look is tapped
- **THEN** all selected photos have the look, and one undo takes it back for all of them

#### Scenario: Nothing to save
- **WHEN** the photo has no edits other than crop and geometry
- **THEN** saving is not offered
