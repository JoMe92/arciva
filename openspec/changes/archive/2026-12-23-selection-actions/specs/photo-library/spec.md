## ADDED Requirements

### Requirement: Select photos of the library
The library SHALL show which photos are selected and which can be, and SHALL offer to select all of them with one action.

#### Scenario: Select all
- **WHEN** a user starts to select, taps "Select all" and all photos of the source are loaded
- **THEN** all photos that match the filters are selected

#### Scenario: Keyboard
- **WHEN** a user presses Ctrl + A in the library
- **THEN** all photos are selected instead of the text of the page

#### Scenario: Phone
- **WHEN** photos are selected on a phone
- **THEN** adding them to a project, turning them and moving them to the trash are at the bottom of the screen, each with a text
