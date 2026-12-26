## Why

The film studio was a mode of each project, with a tab of its own beside "Edit" and a bar above the photos. People who only take digital photos had to see film in their menus. People who scan film had to switch between two places for one photo, and mixed projects needed both.

Other programs do not use a mode either. Lightroom and Capture One let users hide the tools they do not need. darktable (negadoctor) and Negative Lab Pro make developing one step in the list of all others.

## What Changes

- One switch, "Analog photography", in the menu ⋮ and in the settings, stored with the account. It is off for new accounts, and on for those that worked with film before.
- Developing becomes "Film development", the first tool under "Edit". It is one closed line for digital photos, and has one expandable part instead of seven sections.
- "Develop film scans" is in the menu "Auto" for the selected photos. The mode, its tab and its bar are gone.
- "Find frame" is with the other tools for cropping, film data in the tab "Info".
- Comparing always shows the photo without its edits: for film, the scan.

## Impact

- Changed: specification `film-studio`, column `users.analog_tools`, `GET /v1/auth/me`, new `PATCH /v1/auth/me`.
- The development itself, stored edits and film data do not change.
- Not included: a question about negatives when they are imported, and freely arranged tools.
