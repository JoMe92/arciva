# drafts Specification

## Purpose
Define where users find collages, photo books and films and how the editor protects their changes.

## Requirements

### Requirement: Drafts belong to their project
A collage, photo book or film that was started in a project SHALL be listed in this project, beside its photos, on phones and on wide screens. From there a user SHALL be able to open it and to start a new one, with the selected photos or with an empty page. A draft SHALL lead back to its project.

#### Scenario: Draft of a project
- **WHEN** a user makes a collage of three photos of a project and opens the project again
- **THEN** the project lists the collage with its first page, and a tap opens it

#### Scenario: Way back
- **WHEN** a user leaves a draft that was started in a project
- **THEN** the project opens, not a list of all drafts

#### Scenario: Nothing selected
- **WHEN** a user chooses "New…" in the list of a project without selected photos
- **THEN** the draft starts with an empty page, and belongs to the project

#### Scenario: Menu of a photo
- **WHEN** a user right-clicks one of three selected photos of a project
- **THEN** the menu offers a new collage, book or film of the three

#### Scenario: Start from the one remaining mark
- **WHEN** a user unmarks all but one photo in the project grid and starts a draft from the Share and print menu
- **THEN** the draft starts with the remaining marked photo

### Requirement: All drafts in one list
A page below the projects SHALL list the drafts of all projects and those that were started in the library, the newest first, and SHALL say to which project each belongs. The library SHALL NOT have a page for drafts.

#### Scenario: Drafts of two projects
- **WHEN** a user has drafts in two projects
- **THEN** the list shows both, each with the name of its project

#### Scenario: Draft from the library
- **WHEN** a draft was started with photos of the library
- **THEN** it is in the list without a project, and leads back to the list

### Requirement: Changes stay in the editor until saved or discarded
On phones and wide screens the editor SHALL show unsaved changes immediately, even while waiting to send them. It SHALL save automatically and show “Saved” only for the last confirmed content. Before navigating away, including with Back, it SHALL keep the draft open until the latest changes have been saved or the user explicitly discards them.

#### Scenario: Undo before saving
- **WHEN** a user changes the title and undoes the change before the request starts
- **THEN** the status changes from “Saved” to “Not saved” and back to “Saved” without sending a request

#### Scenario: The last save fails on the way out
- **WHEN** a user follows a link while a change is pending and saving fails
- **THEN** the editor keeps the change, explains the failure and offers to retry, cancel leaving or discard the changes
- **AND** a successful retry continues to the original destination

#### Scenario: Back without a connection
- **WHEN** a user edits a draft offline and goes back in the browser
- **THEN** the editor asks before losing the changes and cancelling keeps them available to edit and retry
- **AND** discarding leaves without sending the discarded changes

#### Scenario: Another device has edited the draft
- **WHEN** the server has a different version and the user tries to leave
- **THEN** the editor asks before losing the local version and the user can stay to save it as a copy

#### Scenario: Wait for the new draft
- **WHEN** a user submits the title and format of a new draft
- **THEN** those choices remain stable until the request resolves, and a failure permits correction

### Requirement: Import progress and export in the draft editor
The header of a draft SHALL give access to a running import after the title, on both phones and wide screens. On a wide screen, "Export" SHALL come after the import progress and before the assistant. On a phone, the menu at the end of the header SHALL offer "Export…" first when the draft contains a photo or video. The file formats and action buttons SHALL remain reachable at 200 % text size.

#### Scenario: Edit a collage during an import on a desktop
- **WHEN** a user opens a collage with the assistant enabled while photos are being prepared
- **THEN** the import ring, "Export", the assistant and the menu appear in that order

#### Scenario: Check an import on a phone
- **WHEN** a user edits a collage on a phone in portrait or landscape during an import
- **THEN** the ring in the header opens the import details and closing them returns to the collage
- **AND** the user can open the export dialog from "More actions" without waiting for the import to finish

### Requirement: Working on a draft with little room
The editor SHALL keep the preview, Undo, Redo, page navigation and settings reachable with a device notice, in both phone orientations and with browser text at 200 %. It SHALL allow vertical scrolling when needed. A user SHALL be able to select and edit a small or covered item without dragging.

#### Scenario: An upright phone with large text
- **WHEN** a user opens a draft on a 360×640 phone with a device notice and 200 % text
- **THEN** the preview and both history buttons have room, and no part of the editor requires horizontal scrolling
- **AND** the user can reach the settings and open Export from the header menu for a draft with photos

#### Scenario: A draft with several pages
- **WHEN** a user moves to the next page, opens All pages from the page count and selects the first page
- **THEN** the preview, position and available actions refer to the first page and focus returns to the page count
- **AND** changing the page alone does not change the draft

#### Scenario: A small or covered photo
- **WHEN** less than 44 px of the width or height of an item is on the page, or another item covers its centre
- **THEN** the user can choose it by name, enter its position and size and return to the page with Done
- **AND** the resize handles stay separate, with one handle at the bottom right when both dimensions are under 44 px

### Requirement: Own drafts only
The drafts of a project SHALL only be given to the account they belong to.

#### Scenario: Another account
- **WHEN** another account asks for the drafts of a project that is not its own
- **THEN** the answer is an empty list
