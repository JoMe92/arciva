# photo-trash Specification

## Purpose
Photos that are no longer wanted leave a project or the whole library, can be brought back for a while, and finally free their disk space.

## Requirements

### Requirement: Remove photos from a project
A user SHALL be able to remove the open or selected photos from a project. The photos SHALL stay in the library and in other projects.

#### Scenario: Remove and undo
- **WHEN** a user removes three selected photos and chooses "Undo"
- **THEN** the three photos are back with their rating and edits

#### Scenario: Add again later
- **WHEN** a removed photo is added to the project from the library again
- **THEN** it has the edits it had before

#### Scenario: Undo while a change is pending
- **WHEN** the user chooses Undo before a project removal finishes and only some files are confirmed
- **THEN** the application waits for the reply, reports the changed list and removes this step from Undo and Redo without changing unrelated history

### Requirement: Move photos to the trash
A user SHALL be able to move photos to the trash from a project, from the library and from the large view. Photos in the trash SHALL NOT appear in projects, covers, counts, the library or exports.

#### Scenario: From the library on a phone
- **WHEN** a user selects photos in the library and moves them to the trash
- **THEN** they disappear at once and a message offers "Undo"

#### Scenario: RAW and JPEG of one shot
- **WHEN** a user moves a tile with a RAW and a JPEG file to the trash
- **THEN** both files are moved

#### Scenario: Import again
- **WHEN** a photo in the trash is imported again
- **THEN** it is taken out of the trash

#### Scenario: No connection
- **WHEN** photos cannot be moved to the trash
- **THEN** they come back and stay selected, and the message stays with "Try again"

#### Scenario: A pair changes on another device
- **WHEN** only part of a pair is confirmed while sorting one by one
- **THEN** Arciva reports the changed list and never sends a request to restore the full pair, even for an Undo already waiting

### Requirement: Restore from the trash
The trash SHALL be reachable from the library and SHALL restore photos to the projects they were in, with their edits.

#### Scenario: Restore
- **WHEN** a user restores a photo that belonged to two projects
- **THEN** both projects show it again with their own edits

#### Scenario: Removed before
- **WHEN** a photo had been removed from a project before it was moved to the trash
- **THEN** restoring does not bring it back to that project

#### Scenario: Another device has already restored one of the files
- **WHEN** the server reports fewer restored files than requested
- **THEN** the notice reports the returned count and does not offer to move the original set back to the trash

### Requirement: Look at a photo in the trash
A click or tap on a photo in the trash SHALL show it large, with "Restore" and "Delete for good", and photos SHALL be selected in the same way as in the library. After one of the two, the next photo SHALL be shown.

#### Scenario: Look before deleting
- **WHEN** a user opens a photo in the trash and chooses "Delete for good"
- **THEN** a question comes first, and after confirming it the next photo is shown

#### Scenario: The next page fails
- **WHEN** a user reaches the end of the loaded photos and the next request fails
- **THEN** the loaded photos and selection remain in view, with a way to retry that page

### Requirement: Delete for good
A user SHALL be able to delete selected photos or the whole trash for good after a confirmation. The server SHALL delete photos that have been in the trash for 30 days, or for the configured time.

#### Scenario: Empty the trash
- **WHEN** a user confirms emptying the trash
- **THEN** the photos, their edits and all their files are deleted

#### Scenario: Photo of someone else
- **WHEN** a request names a photo of another account
- **THEN** that photo is not changed

### Requirement: Deleted projects leave nothing behind
Deleting a project SHALL delete its links to photos. If the user chooses to delete its photos too, those that no other project uses SHALL move to the trash.

#### Scenario: Photo in another project
- **WHEN** a project is deleted with its photos and one of them is also in another project
- **THEN** that photo stays

### Requirement: Deleted files stay known
When a photo is deleted for good, the checksums of its files SHALL be kept, so that devices do not send it again on their own. A user SHALL still be able to import it. The checksums SHALL be deleted with the account.

#### Scenario: Still on a device
- **WHEN** a device asks for a file whose photo was deleted for good
- **THEN** the file is reported as deleted

#### Scenario: Imported on purpose
- **WHEN** a user imports a photo that was deleted for good
- **THEN** it is imported like a new one
