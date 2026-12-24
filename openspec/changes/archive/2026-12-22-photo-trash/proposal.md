## Why

A walkthrough of every page and menu at 390×844 and 1440×900 found no way to get rid of a single photo. A blurred shot stays in its project and in the library until the whole project is deleted, and the disk of a Raspberry Pi fills up with it. The only deletion that exists, a project "with its images", cannot be undone.

The review also showed that SQLite does not check references: deleting a project leaves its photo links behind.

## What Changes

- Photos can be removed from a project; they stay in the library and keep their edits in case they come back.
- Photos can be moved to a trash, from a project, from the library and from the large view. This removes them everywhere.
- Both take effect at once without a dialog and offer "Undo".
- The trash has its own page, reached from the library. Photos can be restored with their projects and edits, or deleted for good. After 30 days the server deletes them.
- The library gets a selection mode.
- "Delete images" of a deleted project moves them to the trash.
- SQLite checks references, and links left behind by earlier versions are cleaned up.

## Capabilities

### New Capabilities
- `photo-trash`: remove photos from projects, delete and restore them.

### Modified Capabilities

None.

## Impact

Columns `assets.trashed_at` and `project_assets.removed_at` (added on start). Endpoints for removing, trashing, restoring and deleting. Worker job once a day. Setting `TRASH_RETENTION_DAYS`.
