# overlay-presentation Specification

## Purpose
Define how dialogs, menus and popovers are presented so they always fit the viewport.

## Requirements

### Requirement: Dialogs stay inside the viewport
Dialogs, menus and popovers SHALL be fully inside the viewport, and their content SHALL scroll when it is taller than the available space.

#### Scenario: Filters on a phone
- **WHEN** a user opens Filters on the projects page, in a project or on the library page at 360×640
- **THEN** a bottom sheet leaves the grid in place and the controls for clearing filters and showing the results can be tapped

#### Scenario: Filters in landscape
- **WHEN** a user opens Filters on one of these pages at 844×390
- **THEN** the button to show the matching results stays in the header while the fields scroll

#### Scenario: Filters on desktop
- **WHEN** a user opens the filters at 1440 px width
- **THEN** the popover is anchored to its button and fully visible

### Requirement: Overflow menu
Header actions that do not fit SHALL be available from one overflow menu that closes on Escape, outside tap and after choosing an action. On compact screens every such menu SHALL be a sheet at the bottom, like the dialogs.

#### Scenario: Canvas on a phone
- **WHEN** a photo is selected and the user opens the overflow menu
- **THEN** the Canvas export can be started

#### Scenario: Menu of the header on a phone
- **WHEN** a user opens the menu of the header at 390 px width
- **THEN** its entries are in a sheet at the bottom, over the full width

### Requirement: Safe areas
Fixed bars and sheets SHALL keep their controls outside device safe-area insets.

#### Scenario: Home indicator
- **WHEN** the device reports a bottom safe-area inset
- **THEN** the bottom navigation adds that inset below its buttons

### Requirement: Keyboard in dialogs
A dialog SHALL take the focus when it opens, keep it inside, close with Escape unless it is busy, and return the focus afterwards. If the assistant is open beside a dialog, Tab SHALL lead from one to the other and to nothing else, and Escape SHALL close only the one that has the focus. A dialog SHALL NOT take the focus from somebody who writes in the assistant. A question before something is lost SHALL keep the focus for itself.

#### Scenario: Close with Escape
- **WHEN** a dialog is open and a user presses Escape
- **THEN** it closes and the button that opened it has the focus

#### Scenario: Escape beside the assistant
- **WHEN** the assistant is open beside the settings, and a user presses Escape in the field for the request
- **THEN** the assistant closes, the settings stay open, and the focus is in them

#### Scenario: Tab beside the assistant
- **WHEN** the last control of a dialog has the focus, the assistant is beside it, and a user presses Tab
- **THEN** the first control of the assistant has the focus

### Requirement: Closing a busy dialog
While a dialog must wait for an action to finish, it SHALL disable "×" and its default "Cancel", "Close" or "Done" button. Escape and Back on Android SHALL close neither that dialog nor any dialog underneath. The user SHALL still be able to stop a cancellable action with its own button.

#### Scenario: Deleting for good
- **WHEN** a user confirms emptying the trash and the server has yet to answer
- **THEN** "Cancel" and "×" are disabled and the dialog stays open even on Escape or Back
- **AND** if deletion fails, the user sees the error

#### Scenario: Cancelling an export
- **WHEN** an export is running and the dialog cannot be closed
- **THEN** the user can still choose "Cancel export" to stop the export

### Requirement: Messages can be read in peace
A message about what just happened SHALL stay long enough to use its action, SHALL wait while the pointer or the focus is on it, and SHALL have a button to close it. A failure SHALL stay until it is closed.

#### Scenario: Several messages on a phone
- **WHEN** more than one message above the page waits for an answer on a phone
- **THEN** only one is shown, and the next follows when it is closed

#### Scenario: Message that can wait
- **WHEN** a question to the owner or a new version of the app comes while a page is shown
- **THEN** the page stays where it is, and the message is shown above the next page

#### Scenario: Message about safety
- **WHEN** somebody has logged in on a new device, or other people can open the photos
- **THEN** the message is shown at once

#### Scenario: Login from a new device with large letters
- **WHEN** a user has set the letters of the browser to 200 % and is told about new devices at 360 × 640 px
- **THEN** the whole text and both answers are in sight without scrolling

#### Scenario: Message with large letters
- **WHEN** a message above the page is longer than 45 % of the window
- **THEN** its text can be scrolled, its answers stay in sight, and the page keeps the rest of the window

#### Scenario: Slow reader
- **WHEN** photos were removed and the user moves the pointer onto the message
- **THEN** it stays with "Undo" until the pointer has left it

#### Scenario: Failure
- **WHEN** an action fails
- **THEN** the message stays until the user closes it

#### Scenario: Undone with the keyboard
- **WHEN** the user undoes the step with Ctrl+Z
- **THEN** its message disappears

### Requirement: Flat command menus
Each menu command SHALL be one target across its row, including its icon, shortcut, hint or checked indicator. Unavailable commands and empty groups SHALL be omitted. Removal and deletion commands SHALL form the final group. A menu SHALL NOT open another menu. A command needing input SHALL close the menu and move to a form or dialog.

#### Scenario: Right-click a command on a project tile
- **WHEN** a user right-clicks an entry or presses the menu key in the open actions for a project
- **THEN** only the original menu remains open and no command runs

#### Scenario: Open with an arrow
- **WHEN** a user focuses a menu button and presses Down or Up
- **THEN** the button identifies the open menu and focus goes to the first or last available entry respectively
- **AND** Escape closes the menu and returns focus to the button

#### Scenario: A command becomes unavailable
- **WHEN** an update removes the focused entry
- **THEN** focus goes to an available command or the menu closes if none remain

#### Scenario: Change a setting
- **WHEN** the user taps the indicator beside a checked command
- **THEN** the command runs once, the menu closes and reopening shows the new checked state
