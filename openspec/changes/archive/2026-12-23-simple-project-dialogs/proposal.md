## Why

Walkthrough of the start page (360×640, 390×844, 844×390, 1440×900):

- "New project" needs 845 px, a phone shows 463 of them, a low screen 212. Only the name is required.
- The section "Preview images" does nothing for a project that does not exist yet, and an empty box says that there are no tags.
- If creating fails, the message is behind the dialog, and "Try again" starts with empty fields.
- A tag that was typed but not added is lost.
- The project settings have five buttons of 36 px at the bottom, which take two rows on a phone. One of them opens the project, as the card itself does.

## What Changes

- "New project" asks for the name. Description, client and tags are one tap away.
- Errors are shown in the dialog, and what was typed stays.
- A typed tag counts when the project is saved.
- The project settings are shorter, with buttons that are large enough for a thumb.

## Impact

- Affected specs: project-details (new)
- Affected code: dialogs of the start page
