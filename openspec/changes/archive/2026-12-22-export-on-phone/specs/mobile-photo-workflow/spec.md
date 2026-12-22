## ADDED Requirements

### Requirement: Export without a selection
On compact screens, Export SHALL apply to all photos shown when none is selected, and the dialog SHALL name their number.

#### Scenario: Nothing selected
- **WHEN** a user taps Export in a project with 23 photos and no selection
- **THEN** the dialog opens with the title "Export all photos" and names 23 photos

#### Scenario: Filter active
- **WHEN** a filter shows 4 of 23 photos and none is selected
- **THEN** the export applies to those 4 photos

### Requirement: Reachable export choices
Every choice in the export dialog SHALL have a touch area at least 44 px high on touch screens.

#### Scenario: Radio button
- **WHEN** a user taps the text "Original size" on a phone
- **THEN** the choice is made, and its row is at least 44 px high
