## ADDED Requirements

### Requirement: Reuse the project calendar across ratings
The workspace SHALL reuse the calendar when only marks change. The calendar
SHALL count the photos represented by the grid before filtering, including a
pair only once when shown together.

#### Scenario: Rating confirmed
- **WHEN** a star is added and the server confirms the same photo and date
- **THEN** the dates are reused and filters reflect the new rating

#### Scenario: An upload finishes
- **WHEN** a RAW file becomes the visible member of a pair
- **THEN** the calendar counts the visible photo on its own date

### Requirement: Bound recent project lists
The workspace SHALL discard older lists and their conflict data together when
the recent lists exceed the budget. The current list, the immediately preceding
list and projects with waiting changes SHALL be protected.

#### Scenario: A large project is left with waiting edits
- **WHEN** the user opens several other large projects
- **THEN** the waiting changes and the values they were based on remain available
