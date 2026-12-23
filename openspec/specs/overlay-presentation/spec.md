# overlay-presentation Specification

## Purpose
Define how dialogs, menus and popovers are presented so they always fit the viewport.

## Requirements

### Requirement: Dialogs stay inside the viewport
Dialogs, menus and popovers SHALL be fully inside the viewport, and their content SHALL scroll when it is taller than the available space.

#### Scenario: Filters on a phone
- **WHEN** a user opens the workspace filters at 390 px width
- **THEN** a bottom sheet is shown whose controls, including Reset and Close, can all be tapped

#### Scenario: Filters on desktop
- **WHEN** a user opens the filters at 1440 px width
- **THEN** the popover is anchored to its button and fully visible

### Requirement: Overflow menu
Header actions that do not fit SHALL be available from one overflow menu that closes on Escape, outside tap and after choosing an action.

#### Scenario: Canvas on a phone
- **WHEN** a photo is selected and the user opens the overflow menu
- **THEN** the Canvas export can be started

### Requirement: Safe areas
Fixed bars and sheets SHALL keep their controls outside device safe-area insets.

#### Scenario: Home indicator
- **WHEN** the device reports a bottom safe-area inset
- **THEN** the bottom navigation adds that inset below its buttons

### Requirement: Keyboard in dialogs
A dialog SHALL take the focus when it opens, keep it inside, close with Escape unless it is busy, and return the focus afterwards.

#### Scenario: Close with Escape
- **WHEN** a dialog is open and a user presses Escape
- **THEN** it closes and the button that opened it has the focus
