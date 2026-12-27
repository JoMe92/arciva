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

### Requirement: Purpose first
Before a gallery is made, the user SHALL be asked what it is for: a client selects photos, finished photos are delivered, or photos are only shown. The answer SHALL set what visitors may do, and every option SHALL stay changeable. Without an answer, the photos are only shown.

#### Scenario: Client selects
- **WHEN** the user chooses that a client selects photos
- **THEN** selecting and comments are on, and downloads are off

#### Scenario: Delivery
- **WHEN** the user chooses to deliver finished photos
- **THEN** downloads in full size are on, and selecting is off

#### Scenario: Changed afterwards
- **WHEN** the user chooses a purpose and then turns an option on or off
- **THEN** the gallery is made with this option

### Requirement: Who can open it
Before a gallery is made, the user SHALL choose between the internet and this server, and SHALL read who can open the link in each case: at `localhost` only this computer, in a private network or with Tailscale only the own network. If no gallery host is connected, the owner of the server SHALL be able to set one up in the same dialog without losing anything that was entered, and other users SHALL read that only the owner can do so.

#### Scenario: Set up in between
- **WHEN** the owner has entered a title and options, chooses to set up the internet, and the gallery host is connected
- **THEN** the dialog shows the gallery again with title, options and photos, and creates it on the internet

#### Scenario: Not the owner
- **WHEN** a user who is not the owner shares photos and no gallery host is connected
- **THEN** the internet cannot be chosen, and the dialog says who can set it up

### Requirement: The main action follows from the state
After a gallery was made, in the list and on its page, the main action SHALL be to copy the link if others can open it. If it can only be opened on this computer, the main action SHALL be to put it on the internet, and its link SHALL NOT be offered to be copied. While photos are uploaded, the number of those that have arrived SHALL be shown. The share sheet of the device SHALL only be offered on touch devices; others get a message to copy with the link and its end, which says that there is a password, but not which one.

#### Scenario: Only on this computer
- **WHEN** a gallery was made at `localhost`
- **THEN** the user reads that clients cannot open it, and the main button puts it on the internet

#### Scenario: Message with a password
- **WHEN** the user copies the message of a gallery with a password
- **THEN** the message says that the password follows separately, and does not contain it

### Requirement: Put a gallery on the internet later
The owner of a gallery SHALL be able to move it from this server to the gallery host. Title, photos, end and options SHALL stay. The gallery SHALL get a new link, the old one SHALL stop working at once, and the user SHALL be told before. Selections, notes and messages of visitors from before SHALL stay with the owner, together with those that follow. If the gallery has a password, it SHALL be entered again, because the gallery host checks passwords in another way, and the gallery SHALL never be published without one instead.

#### Scenario: Selection from before
- **WHEN** visitors have sent a selection with notes, and the owner puts the gallery on the internet
- **THEN** the owner still sees the selected photos, the notes and the message, also after new visitors have selected photos there

#### Scenario: Password
- **WHEN** a gallery with a password is put on the internet without entering one
- **THEN** nothing changes, and the gallery stays closed at this server

#### Scenario: Another account
- **WHEN** a second account asks to put this gallery on the internet
- **THEN** the gallery is not found

### Requirement: Progress of a gallery
The page of a gallery SHALL show whether it was shared, was opened, a selection was received and the finished photos were delivered, with the next step. The last two SHALL only be shown if visitors select photos. A selection that arrives after the delivery SHALL be the next step again.

#### Scenario: Selection received
- **WHEN** a visitor has sent a selection
- **THEN** the page offers to take it into the project, and to deliver the finished photos

#### Scenario: Delivered
- **WHEN** the owner has shared the finished photos of a selection from there, and visitors can open them
- **THEN** the page of the first gallery says so with the day, and leads to the second one

### Requirement: Visitors see only the gallery
A gallery SHALL be open to everybody who has its link, without a login. The link SHALL be too long to be guessed, and SHALL give access to nothing but the copies in this gallery.

#### Scenario: Visitor
- **WHEN** somebody without an account opens the link
- **THEN** the photos are shown, without a login, and without the name of the owner unless the owner has entered one

#### Scenario: Other parts of the application
- **WHEN** a visitor calls any other address of the API
- **THEN** the answer is the same as without the link

### Requirement: Copies without private data
A gallery SHALL contain its own copies of the photos, with the edits they had when it was created or last updated, and a long edge of at most 2048 px. For downloads in full size, a gallery on the [gallery host](../gallery-host/spec.md) SHALL also contain edited copies in full size. The copies SHALL contain no metadata, neither place nor camera, and the gallery SHALL NOT tell the file names of the originals.

#### Scenario: Photo with a place
- **WHEN** a photo with GPS data is part of a gallery
- **THEN** no file that a visitor can load contains the place

#### Scenario: Later edits
- **WHEN** the owner edits a photo after the gallery was created
- **THEN** the gallery still shows the photo as it was, until the owner updates it. Link and comments stay

### Requirement: The owner stays in control
The owner SHALL see all own galleries with their first photos and their links, SHALL be able to open each to see all its photos, to add and remove photos, and SHALL be able to change title, end, password and downloads, and to delete a gallery. The owner SHALL see how often a gallery was opened and when last. The link SHALL stop working at once when the gallery is deleted or has ended, also for single photos.

#### Scenario: Delete
- **WHEN** the owner deletes a gallery
- **THEN** its link and the addresses of its photos do not work any more, and its copies are deleted

#### Scenario: Which photos are shared
- **WHEN** the owner opens one of the own galleries
- **THEN** all shared photos are shown as visitors see them, with what visitors said about each

#### Scenario: Photo removed from the gallery
- **WHEN** the owner removes a photo from the gallery
- **THEN** visitors do not see it any more, it stays in the library, and the other photos keep their numbers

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
If the owner asks for it, visitors SHALL be able to choose photos of a gallery, to write a note for each photo, and to send the selection with a message. On the own server, all visitors of a link SHALL share one selection. On the gallery host, visitors SHALL enter a name, and each SHALL have an own selection. After it was sent, it SHALL NOT change until the owner opens it again. Only the owner SHALL see which photos of the library were chosen.

#### Scenario: Client chooses
- **WHEN** a visitor chooses two photos, writes a note for a third one and sends the selection
- **THEN** the owner sees the two photos and the note, and can mark the two as picks in their project or collect them in a new one

#### Scenario: Two visitors on the gallery host
- **WHEN** two visitors choose different photos
- **THEN** neither changes the selection of the other, and the owner sees who chose what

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

### Requirement: Stars and comments of visitors
If the owner allows it, visitors of a gallery on the gallery host SHALL be able to give stars, to comment on photos and on the gallery, and to mark a place on a photo. The owner SHALL be able to answer, to close and to delete comments. Texts SHALL be shown as text only. Nothing of it SHALL change the marks of the owner.

#### Scenario: Marked place
- **WHEN** a visitor marks an area on a photo and writes "Please remove"
- **THEN** the owner sees the area on this photo, and can answer

#### Scenario: Different opinions
- **WHEN** the owner gave a photo two stars and a visitor gives it five
- **THEN** the two stars of the owner stay
