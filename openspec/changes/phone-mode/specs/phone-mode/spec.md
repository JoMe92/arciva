## ADDED Requirements

### Requirement: A choice of view
The Android app with a server SHALL offer Phone mode in Settings under General and remember it on this device for this server and account. The full view SHALL be the default. Changing the view MUST NOT change permissions, backup rules, pending work, AI consent, photos or projects.

#### Scenario: First use
- **WHEN** a user who has never set up a backup switches on Phone mode and closes Settings
- **THEN** Photos opens with an offer to set up the backup
- **AND** no access is requested and no upload starts

#### Scenario: Existing backup
- **WHEN** a user with two rules switches back to the full view while a video is waiting for Wi-Fi
- **THEN** the full library opens, both rules stay as they were and the video still waits for Wi-Fi

#### Scenario: Second account
- **WHEN** another person signs in on the same phone for the first time
- **THEN** they start in the full view and see none of the first person's photos, search results, backup counts, failures or undo actions
- **AND** when the first person returns, their choice of view is restored

#### Scenario: Same person on a second device
- **WHEN** a user switches on Phone mode and opens Arciva on a computer
- **THEN** the computer still starts with projects

#### Scenario: Direct link
- **WHEN** the app opens a project link or receives a photo shared from another app
- **THEN** the requested destination opens and the choice of start page stays as it was

### Requirement: Camera and timeline
Phone mode SHALL start on Photos, with a single timeline by capture date, newest first, including the account library and eligible local photos. It SHALL show pending files distinctly and keep the position when the user returns from a picture. The system camera SHALL be reachable in the header if available. Opening it MUST NOT start an import.

#### Scenario: A photo on the way home
- **WHEN** a user takes a picture without Wi-Fi in a camera album set to Wi-Fi only and returns to Photos
- **THEN** it appears under its day and says that it waits for Wi-Fi
- **AND** when the backup finishes it stays in the timeline once and loses the waiting mark

#### Scenario: Camera cancelled
- **WHEN** a user returns from the camera without taking a picture
- **THEN** the same photos are shown and no file is queued

#### Scenario: Replacement phone
- **WHEN** a user opens Photos on another phone before choosing albums there
- **THEN** earlier server photos appear, including those of unknown origin and those imported by hand

### Requirement: Start and follow a backup
Photos SHALL lead directly to setup or the state of this account's phone backup. Setup SHALL show the destination, albums, date range and network before sending anything. The initial choice SHALL be the camera album when known, existing and new photos and videos, unmetered Wi-Fi and no project. Existing rules SHALL remain editable individually.

#### Scenario: First rule
- **WHEN** a user accepts the initial choices and starts the backup
- **THEN** only the selected camera album gets a rule, no project is made and new photos are sent in the background when the rules allow

#### Scenario: Access refused
- **WHEN** the user denies photo access
- **THEN** setup explains how to grant it later, no rule is saved and existing server photos stay available

#### Scenario: Shared phone
- **WHEN** another account owns the active backup
- **THEN** setup explains the effect on that backup and leaves it alone until the new owner explicitly agrees

### Requirement: Check recovery
After the first upload the backup details SHALL explain how to check a picture on another device and where to download the original files. The check MUST NOT start a download or mark other files as verified.

#### Scenario: Check from a computer
- **WHEN** a user wants to check the backup before leaving another service
- **THEN** they can see what failed and what was left out, how to find a photo in the same account on a computer and how to get the archive of originals

### Requirement: Honest backup state
The summary SHALL say what is waiting or needs attention and lead to details for each rule. It MUST NOT claim every photo is safe from a finished queue, zero counts, an old answer or a missing permission. It SHALL distinguish excluded files from failures and pending uploads.

#### Scenario: Different reasons
- **WHEN** two files wait for Wi-Fi, one waits for the server and a video exceeds the server limit
- **THEN** the summary leads with the failed video and the details distinguish all three reasons

#### Scenario: Zeroes after saving
- **WHEN** the app has saved a rule and has not counted its files yet
- **THEN** the summary says that the backup is being checked

#### Scenario: Nothing pending
- **WHEN** the last run ended and a file on the phone was deliberately deleted in Arciva
- **THEN** the summary can say that nothing waits for upload and the file is never described as safely stored

### Requirement: Find a picture
Search SHALL offer words, dates and available kinds of photo, with visible filters, a result count when known and a way to clear the filters. It SHALL work without recognition or AI. It SHALL tell the user when local photos are left out or the server cannot answer.

#### Scenario: Boat in May
- **WHEN** a user chooses May 2026, searches for a keyword on a picture from an earlier phone, opens the result and goes back
- **THEN** the same filters and results are visible at the same position
- **AND** Photos still shows the unfiltered timeline

#### Scenario: Offline
- **WHEN** the server cannot answer a search
- **THEN** the search and any loaded results stay, the app explains what is missing and it retries when the connection returns

### Requirement: Review unwanted photos
Clean up SHALL separate reviewing phone photos in Arciva from freeing device space. It SHALL offer similar shots and screenshots when available without requiring AI. It MUST NOT preselect files for deletion or delete on a suggestion. The user SHALL be able to keep, skip, move to Arciva's trash, undo and restore.

#### Scenario: Review a screenshot
- **WHEN** a user moves a screenshot to the trash
- **THEN** it leaves the library and projects, the phone file is untouched and the message offers Undo
- **AND** restoring it from the trash brings it back to its former projects with its edits

#### Scenario: A picture from the wrong account
- **WHEN** a second account opens Clean up or tries to restore a photo of the first
- **THEN** no group, count or thumbnail of the first account is shown and the photo is unchanged

#### Scenario: Local photo
- **WHEN** a picture has yet to reach the server
- **THEN** neither Arciva's trash nor the action to free space is offered for that picture

### Requirement: Free space only for verified copies
Phone mode SHALL offer to free space only on Android 11 or later when the app can check the original files. The action SHALL name the phone, show an estimate and require confirmation. Before removal the app SHALL verify each file against a live original for this account on its server. The action MUST NOT include deleted or trashed files, changed files, pending edits or any file whose copy cannot be verified.

#### Scenario: Server unavailable
- **WHEN** the server cannot be reached after the estimate
- **THEN** no unverified file is removed and the app explains why

#### Scenario: New edit or deletion
- **WHEN** a photo has a pending edit or has gone to the server trash since the estimate
- **THEN** it stays on the phone even if other files can go

#### Scenario: Android confirmation
- **WHEN** a user confirms one batch and cancels the next
- **THEN** only the confirmed and verified copies leave the phone, the originals on the server stay and the result counts only actual removals
