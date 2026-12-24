# Import without a form

## Why

The walkthrough on phones showed that the import dialog of a project lists every file twice, lets a tile cover "Clear selection", and explains itself with "To YYYY/MM/DD", "1 item across 1 folder" and "PENDING". It offers folders, which phones do not have. The choice "Ignore duplicates" has no effect, because the server never knew it.

While photos are uploaded, the dialog has to stay open: closing it stops the import. One failed photo stops all that follow, without a way to try again. A broken upload leaves an empty photo in the project for good. If the connection broke right before the end of an upload and the photo was imported again, it was even shown as ready although its file was never stored.

## What Changes

- The dialog asks for the source, shows the photos once, and imports those that are not taken out. Folders and drag & drop are only offered where they exist. Files that are no photos are left out.
- The import runs in the background, on every page, also for the library. Photos appear in the project as they arrive. The screen of a phone stays on meanwhile.
- A failed photo does not stop the others and can be tried again without leaving an empty one.
- Photos that never arrived are removed after a day. A photo that is imported again gets the file it was missing.
- Photos of the library take over ratings and edits with one checkbox, as in the library itself, instead of a second dialog.

## Impact

- Specs: `photo-import`
- Code: `ImportDialog`, `ImportFromLibrary`, `ImportStatus` (new), `importPhotos`, `ProjectWorkspace`, `Library`, `routers/uploads`, `services/dedup`, `services/trash`, worker
