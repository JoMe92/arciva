# keyboard-shortcuts Specification

## Purpose
Define the shortcuts that work on more than one page, and how users find them. The shortcuts for working on photos are described with the features they belong to.

## Requirements

### Requirement: List of shortcuts
`?` SHALL show the shortcuts of the current page and those that work everywhere.

#### Scenario: Shortcuts of the library
- **WHEN** a user presses `?` in the library
- **THEN** a dialog lists the keys of the library, of the open photo and of every page

### Requirement: Going to a page
Shift + P, Shift + L and Shift + A SHALL open the projects, the library and the archive from every page.

#### Scenario: From a project to the library
- **WHEN** a user presses Shift + L in a project
- **THEN** the library opens

### Requirement: Shortcuts do not get in the way
Shortcuts without Ctrl SHALL do nothing while the user writes. The shortcuts for pages, for `/`, `N`, `E`, `I` and `L` SHALL do nothing while a dialog or a menu is open.

#### Scenario: Name of a project
- **WHEN** a user types a capital L in the name of a project
- **THEN** the page does not change

### Requirement: Same key for the same action
`E` SHALL export, `I` SHALL show the info, `R` SHALL turn, and `/` SHALL go to the search wherever the page has it. `N` SHALL create a project on the projects page.

#### Scenario: Export from a project and the library
- **WHEN** photos are selected and a user presses `E`
- **THEN** the export dialog opens for these photos, in a project as well as in the library

### Requirement: Ratings with keys
In a project, `1` to `5`, `6` to `0`, `P` and `X` SHALL give all selected photos the same rating, label, pick or rejection. If all of them have it already, the key SHALL take it away.

#### Scenario: Removing stars
- **WHEN** two selected photos have three stars and a user presses `3`
- **THEN** both have no stars

### Requirement: Sliders do not keep the keyboard
After a slider was moved with mouse or finger, the keys SHALL belong to the photos again. A slider reached with the Tab key SHALL keep the arrow keys.

#### Scenario: Next photo after an edit
- **WHEN** a user moves the exposure with the mouse and then presses the right arrow key
- **THEN** the next photo opens and the exposure does not change
