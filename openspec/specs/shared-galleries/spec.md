# shared-galleries Specification

## Purpose
Show chosen photos to people without an account by passing on a link, and keep everything else private.

## Requirements

### Requirement: Gallery from chosen photos
A user SHALL be able to share up to 500 photos of a project or of the library as a gallery, with a title, an end a password if wanted, and the choice whether downloads are offered. Without other choices, the link SHALL end after 30 days and SHALL offer no downloads.

#### Scenario: Share selected photos
- **WHEN** a user selects three photos and creates a gallery
- **THEN** the user gets a link, and the gallery shows these three photos in this order

#### Scenario: Photos of another account
- **WHEN** a request names a photo that belongs to another account
- **THEN** no gallery is created

### Requirement: Visitors see only the gallery
A gallery SHALL be open to everybody who has its link, without a login. The link SHALL be too long to be guessed, and SHALL give access to nothing but the copies in this gallery.

#### Scenario: Visitor
- **WHEN** somebody without an account opens the link
- **THEN** the photos are shown, without a login and without the name of the owner

#### Scenario: Other parts of the application
- **WHEN** a visitor calls any other address of the API
- **THEN** the answer is the same as without the link

### Requirement: Copies without private data
A gallery SHALL contain its own copies of the photos, with the edits they had when it was created and a long edge of at most 2048 px. The copies SHALL contain no metadata, neither place nor camera, and the gallery SHALL NOT tell the file names of the originals.

#### Scenario: Photo with a place
- **WHEN** a photo with GPS data is part of a gallery
- **THEN** no file that a visitor can load contains the place

#### Scenario: Later edits
- **WHEN** the owner edits a photo after the gallery was created
- **THEN** the gallery still shows the photo as it was

### Requirement: The owner stays in control
The owner SHALL see all own galleries with their first photos and their links, and SHALL be able to change title, end, password and downloads, and to delete a gallery. The owner SHALL see how often a gallery was opened and when last. The link SHALL stop working at once when the gallery is deleted or has ended, also for single photos.

#### Scenario: Delete
- **WHEN** the owner deletes a gallery
- **THEN** its link and the addresses of its photos do not work any more, and its copies are deleted

#### Scenario: Photo in the trash
- **WHEN** the owner moves a photo to the trash
- **THEN** galleries do not show it any more, until it is restored

#### Scenario: Ended or never there
- **WHEN** somebody opens a link that has ended, was deleted or never existed
- **THEN** the answer is the same for all three

#### Scenario: Passed on
- **WHEN** a gallery was opened more often than the owner expects
- **THEN** the list of galleries shows the number, and the owner can set a password or delete it

#### Scenario: Another account
- **WHEN** a second account asks for, changes or deletes this gallery
- **THEN** the gallery is not found

### Requirement: Galleries of a locked account
While an account is locked, its galleries SHALL NOT open, with the same answer as for a gallery that does not exist.

#### Scenario: Locked and unlocked
- **WHEN** the owner of the server locks an account and unlocks it later
- **THEN** its links do not work in between, and work again afterwards

### Requirement: Links stay secret
The secret part of a link SHALL NOT appear in the logs of the application, and the database SHALL only hold it encrypted. Pages and photos of a gallery SHALL ask search engines not to list them, and SHALL NOT pass their address on to other websites.

#### Scenario: Log
- **WHEN** a visitor opens a gallery
- **THEN** the log shows the request without the secret part

#### Scenario: Copy of the database
- **WHEN** somebody has a copy of the database, but not the secret key of the server
- **THEN** no link of a gallery can be read from it

#### Scenario: Earlier version
- **WHEN** a server with galleries from an earlier version is updated
- **THEN** their links still work, and the database no longer shows them

### Requirement: Gallery with a password
If a gallery has a password, visitors SHALL see nothing of it, not even the title, before they have entered it. A password SHALL have at least 8 characters and SHALL NOT be one that is easy to guess. Wrong passwords SHALL be limited for each address and for the gallery as a whole. A new password SHALL end all earlier visits.

#### Scenario: Link without the password
- **WHEN** somebody has only the link of a gallery with a password
- **THEN** neither the title nor any photo can be loaded

#### Scenario: Right password
- **WHEN** a visitor enters the password
- **THEN** the gallery opens on this device for a day, without asking again

#### Scenario: Changed
- **WHEN** the owner changes the password
- **THEN** visitors who were in the gallery have to enter the new one

### Requirement: Selection by visitors
If the owner asks for it, visitors SHALL be able to choose photos of a gallery, to write a note for each photo, and to send the selection with a message. All visitors of a link SHALL share one selection. After it was sent, it SHALL NOT change until the owner opens it again. Only the owner SHALL see which photos of the library were chosen.

#### Scenario: Client chooses
- **WHEN** a visitor chooses two photos, writes a note for a third one and sends the selection
- **THEN** the owner sees the two photos and the note, and can mark the two as picks in their project or collect them in a new one

#### Scenario: Number of photos
- **WHEN** the owner expects 20 photos and a visitor chooses 23
- **THEN** the gallery says that these are 3 more, and accepts them

#### Scenario: Already sent
- **WHEN** a visitor changes the selection after it was sent
- **THEN** nothing changes, and the gallery says why

#### Scenario: Not asked for
- **WHEN** the owner did not ask for a selection, or the visitor has not entered the password
- **THEN** no selection is kept

#### Scenario: New for the owner
- **WHEN** a visitor has sent a selection, and the owner opens any page of the application
- **THEN** the library in the navigation and the gallery are marked, until the owner has opened the selection, which is also possible if it has no photos
