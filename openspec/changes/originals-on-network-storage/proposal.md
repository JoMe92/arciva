## Why

Photo archives outgrow the disk of a small server. People keep them on a NAS, and want to find them there without Arciva too: in ordinary folders with ordinary names. Until now, all files of Arciva were in one folder, originals were named after their checksum, and a drive that was not connected looked like an empty library.

## What Changes

**First part: originals in a place of their own**
- The setting `ORIGINALS_DIR` names a folder for the originals. Database, previews, edits and uploads stay on the server.
- A command brings the originals there, compares every copy and marks the folder.
- Arciva notices when the drive is gone or another one is in its place. Browsing goes on, imports wait, and nothing is deleted.
- The settings show the folder, its state and the free space.

**Second part: folders by year and month**
- Originals are stored as `<year>/<month>/<name of the file>`, for each account in a folder of its own. Photos without a date go to a folder for them.
- Files with the same name in a month get a number. RAW, JPEG and XMP files of a shot keep the same one.
- A photo moves when its capture date is corrected.
- A command moves existing originals to the new names. Until then they keep theirs.

**Third part: backup next to the originals**
- Every night, a copy of the database, the masks of edits and a readable list of the projects are written to the drive.

**Later**
- Folders that exist already are read without copying them.

## Impact

- New capability: originals-storage
- `assets.storage_uri` has the place of each original already. New column `users.originals_folder` with the name of the folder of an account
- Affected code: storage, worker, trash, settings page

## Limits

- Arciva does not connect drives. That needs rights and passwords it should not have.
- In the desktop application, the folder cannot be chosen yet.
- Files must not be renamed or moved on the drive by hand.
