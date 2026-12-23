## ADDED Requirements

### Requirement: Keyboard in dialogs
A dialog SHALL take the focus when it opens, keep it inside, close with Escape unless it is busy, and return the focus afterwards.

#### Scenario: Close with Escape
- **WHEN** a dialog is open and a user presses Escape
- **THEN** it closes and the button that opened it has the focus
