## ADDED Requirements

### Requirement: Turn photos of the library
A user SHALL be able to turn photos in the library, including those that belong to no project, and to undo it.

#### Scenario: Selection
- **WHEN** a user turns selected photos in the library
- **THEN** they are shown upright without loading the library again, stay selected, and a message offers to undo it

#### Scenario: Open photo
- **WHEN** a user turns the open photo of the library
- **THEN** it is shown upright, and in all of its projects as well

#### Scenario: Photo of another user
- **WHEN** a request names a photo of another user
- **THEN** that photo does not change
