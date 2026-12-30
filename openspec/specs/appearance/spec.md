# appearance Specification

## Purpose
Define the light and the dark theme, how they are chosen, and that both can be read.

## Requirements

### Requirement: Legible in both themes
Text SHALL have a contrast of at least 4.5 to 1 against its background in the light and in the dark theme. Large text SHALL have at least 3 to 1. Field outlines and both parts of a slider track SHALL have at least 3 to 1 against each surface on which they appear. Disabled controls are exempt.

#### Scenario: Recognize a field before focusing it
- **WHEN** a user opens a form in either theme
- **THEN** the outline of an enabled field has at least 3 to 1 contrast against the field and the surrounding surface before it receives focus

#### Scenario: Read a slider on a tinted panel
- **WHEN** a user moves a slider in the HSL panel in either theme
- **THEN** the filled and unfilled parts of the track have at least 3 to 1 contrast against the panel and against each other

#### Scenario: Adjust a photo in the dark theme
- **WHEN** a user opens the adjustment panel in the dark theme
- **THEN** its tabs, cards and labels are drawn in dark theme colors and can be read

#### Scenario: Error message
- **WHEN** an error or a delete action is shown in either theme
- **THEN** its text reaches the required contrast

### Requirement: Colors are defined
Every color variable that the interface uses SHALL be defined for the light and the dark theme. Components SHALL use these variables without a fixed fallback color, including in inline styles and SVG.

#### Scenario: A new variable is used
- **WHEN** a component uses a color variable that the stylesheet does not define
- **THEN** the automated tests fail

### Requirement: Design system
The interface SHALL be described by the design system in `docs/design-system`. The tokens, classes and components it names SHALL exist, and its pairs of colors SHALL have a contrast of at least 4.5 to 1 for text and 3 to 1 for shapes in both themes.

Buttons SHALL use the shared control for their role and overlays SHALL use the named level for their purpose.

#### Scenario: A filter button with active filters on a wide screen
- **WHEN** a user applies a filter and closes the dialog
- **THEN** the shared secondary button still shows that filters apply and reports that the dialog is closed

#### Scenario: The map cannot load its tiles
- **WHEN** the map shows a failure and the user opens a menu over the map
- **THEN** the failure stays above the map controls and below the menu

#### Scenario: A token is renamed
- **WHEN** a token, class or component is renamed, but not in the design system
- **THEN** the automated tests fail

#### Scenario: A color becomes too pale
- **WHEN** a color is changed so that one of the pairs loses its contrast in one theme
- **THEN** the automated tests fail

### Requirement: Chosen segment in a form or toolbar
In both themes, a form and a toolbar SHALL mark the chosen segment with the same background and inner edge. The edge SHALL have a contrast of at least 3 to 1 against the background. Keyboard focus SHALL be visible separately from the choice. Controls over a photo MAY use their own contrasting colors.

On touch screens each view button SHALL have its own target of at least 44 × 44 CSS pixels. Buttons SHALL wrap in narrow panels and stay in one row in scrolling strips.

#### Scenario: Choose a source on a small phone
- **WHEN** a user opens the library at 360×640 and taps the bottom edge of "All" after choosing "Projects"
- **THEN** all photos are shown and the source buttons and "Select" still fit in one row

#### Scenario: Focus moves without changing the view
- **WHEN** Grid is pressed in the toolbar and the user tabs to List
- **THEN** Grid keeps the same mark as a checked choice in a form and List has the focus ring

#### Scenario: Changing the contents of a panel
- **WHEN** the user switches from Info to Edit in a panel
- **THEN** Edit is the selected tab for that panel and keeps the appearance of a tab

### Requirement: Fields in dialogs
Dialogs and sheets SHALL use the shared field for entering a value or choosing one from a list. Fields and native color inputs SHALL take their corner radius from `--radius-card`. Search fields SHALL keep their pill shape.

#### Scenario: Edit the texts of a photo
- **WHEN** a user opens "Title and keywords" on a phone or a desktop
- **THEN** the title and the multiline caption have the same corners

#### Scenario: Pick a background for a social media image
- **WHEN** the dialog offers a custom color beside the round swatches
- **THEN** the color input has the same corner radius as a text field

#### Scenario: Design system gallery on a phone
- **WHEN** a developer opens `/design-system.html` at 360 or 390 px, including with browser text at 200 %
- **THEN** the examples fit without scrolling the page sideways, labels of choices do not overlap and each tab has a touch area of at least 44 by 44 px

### Requirement: Working examples of recovery
The development gallery SHALL let a reader exercise the real components with local sample data. Returning from a missing result SHALL be repeatable without signing in or changing any stored photos or settings.

#### Scenario: Compare two reasons for a blank list
- **WHEN** a reader switches from a filtered result to an offline example
- **THEN** the example explains the wait for the connection and lets the reader simulate its return
- **AND** clearing the filters is available only in the filtered example

#### Scenario: Complete a failed request in the example
- **WHEN** the reader tries again and simulates a reply
- **THEN** the example first shows the busy button, then the sample list and a way to start over

### Requirement: Choice of the theme
The settings SHALL let the user choose between the theme of the device, light and dark, and the choice SHALL be kept on that device.

#### Scenario: Follow the device
- **WHEN** "System" is chosen and the device changes its theme, more than once
- **THEN** the application changes with it each time

#### Scenario: Fixed theme
- **WHEN** "Dark" is chosen and the device uses the light theme
- **THEN** the application stays dark, also after it is opened again

### Requirement: Neutral ground around a photo
An open photo in the workspace SHALL lie on the same gray without color in project detail, the library, the trash, similar photos and each pane of a comparison. This SHALL also apply when the workspace fills the window. Viewer bars and controls over the picture SHALL remain legible on every ground. The settings SHALL let the user choose a light, medium or dark gray, or one that follows the theme, and the choice SHALL be kept on that device.

#### Scenario: Dark gray in the light theme
- **WHEN** "Dark gray" is chosen and the theme is light
- **THEN** an open photo lies on dark gray, also after the application is opened again

#### Scenario: Compare on light gray
- **WHEN** a user chooses light gray, opens a photo in the library, opens it in a project and compares it with a rejected photo
- **THEN** the space around each picture is the same light gray throughout
- **AND** only the rejected picture is dimmed, with the rating controls and any preview message still legible

#### Scenario: Show only the photo
- **WHEN** a user switches to "Only the photo" in the library or a project
- **THEN** the ground is black, as in a slideshow even while its controls are visible
- **AND** leaving "Only the photo" restores the chosen gray

### Requirement: Settings from every start page
The settings SHALL be reachable from the header of the project overview, library, archive and trash.

#### Scenario: Library on a phone
- **WHEN** a user opens the menu of the library at 390 px width
- **THEN** it contains the settings

### Requirement: Know where you are and find help
The tab of the browser SHALL be named after the open page or project. The header menu SHALL lead to the user guide. Settings SHALL be in this menu or on a button beside it. "Log out" SHALL be a menu entry for a signed-in user and SHALL name the account. With a project photo open on a phone, only the settings SHALL remain of these entries, as specified in `adaptive-layout`.

The editor of a collage, book or film SHALL offer these entries in the same menu as the draft actions on phones and wide screens. It SHALL keep the draft open when showing the guide or settings and SHALL save pending changes before opening settings or logging out.

#### Scenario: Two projects in two tabs
- **WHEN** a user opens the projects "Lisbon trip" and "Wedding" in two tabs
- **THEN** the names of the tabs tell them apart

#### Scenario: Help while working on a collage
- **WHEN** a user chooses "User guide" in the menu of a collage
- **THEN** the guide opens in a new tab and the same page and selection stay open in the editor

#### Scenario: An unsaved draft
- **WHEN** a user changes a draft and immediately chooses "Settings" or "Log out", but the change cannot be saved
- **THEN** the session and editor stay open with the change and a way to retry or resolve the conflict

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
