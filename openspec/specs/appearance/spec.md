# appearance Specification

## Purpose
Define the light and the dark theme, how they are chosen, and that both can be read.

## Requirements

### Requirement: Legible in both themes
Text SHALL have a contrast of at least 4.5 to 1 against its background in the light and in the dark theme. Large text SHALL have at least 3 to 1. Disabled controls are exempt.

#### Scenario: Adjust a photo in the dark theme
- **WHEN** a user opens the adjustment panel in the dark theme
- **THEN** its tabs, cards and labels are drawn in dark theme colors and can be read

#### Scenario: Error message
- **WHEN** an error or a delete action is shown in either theme
- **THEN** its text reaches the required contrast

### Requirement: Colors are defined
Every color variable that the interface uses SHALL be defined for the light and the dark theme.

#### Scenario: A new variable is used
- **WHEN** a component uses a color variable that the stylesheet does not define
- **THEN** the automated tests fail

### Requirement: Design system
The interface SHALL be described by the design system in `docs/design-system`. The tokens, classes and components it names SHALL exist, and its pairs of colors SHALL have a contrast of at least 4.5 to 1 for text and 3 to 1 for shapes in both themes.

#### Scenario: A token is renamed
- **WHEN** a token, class or component is renamed, but not in the design system
- **THEN** the automated tests fail

#### Scenario: A color becomes too pale
- **WHEN** a color is changed so that one of the pairs loses its contrast in one theme
- **THEN** the automated tests fail

### Requirement: Choice of the theme
The settings SHALL let the user choose between the theme of the device, light and dark, and the choice SHALL be kept on that device.

#### Scenario: Follow the device
- **WHEN** "System" is chosen and the device changes its theme, more than once
- **THEN** the application changes with it each time

#### Scenario: Fixed theme
- **WHEN** "Dark" is chosen and the device uses the light theme
- **THEN** the application stays dark, also after it is opened again

### Requirement: Neutral ground around a photo
An open photo in the workspace SHALL lie on a gray without color. The settings SHALL let the user choose a light, medium or dark gray, or one that follows the theme, and the choice SHALL be kept on that device.

#### Scenario: Dark gray in the light theme
- **WHEN** "Dark gray" is chosen and the theme is light
- **THEN** an open photo lies on dark gray, also after the application is opened again

### Requirement: Settings from every start page
The settings SHALL be reachable from the header of the project overview, library, archive and trash.

#### Scenario: Library on a phone
- **WHEN** a user opens the menu of the library at 390 px width
- **THEN** it contains the settings

### Requirement: Know where you are and find help
The tab of the browser SHALL be named after the open page or project. The menu of every page SHALL lead to the user guide. "Log out" SHALL be an entry of a menu, so that one wrong press does not end the session, and SHALL name the account.

#### Scenario: Two projects in two tabs
- **WHEN** a user opens the projects "Lisbon trip" and "Wedding" in two tabs
- **THEN** the names of the tabs tell them apart

### Requirement: Deleting looks like deleting
The last step of deleting something that cannot be brought back SHALL use the button for danger, and SHALL say what is lost.

#### Scenario: Delete a project
- **WHEN** a user is asked before a project is deleted
- **THEN** the dialog says that its ratings, edits and versions are lost, and that the original photos stay

### Requirement: Controls distinguish commands, values and details
The interface SHALL distinguish a command button from a choice that shows the selected value and a disclosure that reveals details in place. A group SHALL have at most one enclosing frame. A focus outline and the indication of selection SHALL remain distinct. A pressed button SHALL keep its name and size and expose its state.

#### Scenario: Details in a card
- **WHEN** a user opens the list of failed backups in a backup card
- **THEN** the summary changes its expanded state and the list appears within the existing frame

#### Scenario: Choose a value
- **WHEN** a user chooses an option from a file format field and closes its containing disclosure
- **THEN** opening the disclosure again shows the chosen value without running an export

#### Scenario: A tool keeps its state
- **WHEN** a user activates a toggle button and moves keyboard focus elsewhere
- **THEN** the button still shows and reports that it is pressed

### Requirement: Design rules for development
The development gallery and the command line SHALL look up the same active rules by number or words and return the explanation, guide reference and checks. The command line SHALL return machine-readable JSON.

#### Scenario: Look up a numbered rule
- **WHEN** a developer or coding agent looks up MENU-1
- **THEN** the result is that active rule alone, excluding MENU-10 and retired rules
