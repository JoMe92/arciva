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
- **THEN** the photos are shown, without a login, and without the name of the owner unless the owner has entered one

#### Scenario: The same page everywhere
- **WHEN** a visitor opens a gallery on the own server, in the desktop application or on the gallery host
- **THEN** the page looks the same and offers the same. Visitors do not load the application of the owner

#### Scenario: Other parts of the application
- **WHEN** a visitor calls any other address of the API
- **THEN** the answer is the same as without the link

### Requirement: Copies without private data
A gallery SHALL contain its own copies of the photos, with the edits they had when it was created or last updated, and a long edge of at most 2048 px. For downloads in full size, a gallery SHALL also contain edited copies in full size. The copies SHALL contain no metadata, neither place nor camera, and the gallery SHALL NOT tell the file names of the originals.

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
If the owner asks for it, visitors SHALL be able to choose photos of a gallery, and to send the selection with a message. They SHALL enter a name first, and each SHALL have an own selection, on the own server as on the [gallery host](../gallery-host/spec.md). After it was sent, it SHALL NOT change until the owner opens it again. Only the owner SHALL see which photos of the library were chosen.

#### Scenario: Client chooses
- **WHEN** a visitor chooses two photos and sends the selection
- **THEN** the owner sees the two photos, and can mark the two as picks in their project or collect them in a new one

#### Scenario: Selection of an earlier version
- **WHEN** the own server is updated, and a gallery has a selection that all visitors of the link shared
- **THEN** photos, message and the time it was sent stay, notes are comments, and the first visitor who enters a name goes on with it

#### Scenario: Two visitors
- **WHEN** two visitors choose different photos
- **THEN** neither changes the selection of the other, and the owner sees who chose what

#### Scenario: Number of photos
- **WHEN** the owner expects 20 photos and a visitor chooses 23
- **THEN** the gallery says that these are 3 more, and accepts them

#### Scenario: Already sent
- **WHEN** a visitor changes the selection after it was sent
- **THEN** nothing changes, and the gallery says why

#### Scenario: Sending
- **WHEN** a visitor wants to send the selection
- **THEN** the page names the owner if the name is known, says how many photos are sent and that the selection cannot be changed afterwards, and then shows for good that and when it was sent

#### Scenario: Only comments
- **WHEN** a visitor has written comments or given stars but selected no photo
- **THEN** the selection can be sent, and the page says that comments and stars have arrived already

#### Scenario: Not asked for
- **WHEN** the owner did not ask for a selection, or the visitor has not entered the password
- **THEN** no selection is kept

#### Scenario: New for the owner
- **WHEN** a visitor has sent a selection, and the owner opens any page of the application
- **THEN** the library in the navigation and the gallery are marked, until the owner has opened the selection, which is also possible if it has no photos

### Requirement: Help for visitors
The page SHALL say in a few steps what a visitor can do, only for what the owner allows. It SHALL be possible to close this and to open it again. The text SHALL say whether something has to be sent.

#### Scenario: Selection asked for
- **WHEN** a visitor opens a gallery with a selection for the first time
- **THEN** the steps say how to select, what an open photo offers, and which button sends

#### Scenario: Only comments allowed
- **WHEN** the owner asks for no selection but allows comments
- **THEN** the page says that they arrive at once, and offers nothing to send

### Requirement: Selecting many photos
Visitors SHALL be able to select photos by tapping anywhere on them, to select all shown photos and to take that back. On a computer, Shift SHALL select a range, and the space bar SHALL select the open photo. Many photos SHALL be one request, which changes all of them or none, and SHALL keep their stars.

#### Scenario: All photos with comments
- **WHEN** a visitor shows only photos with comments and selects all
- **THEN** only these are selected, and the number on the button said how many

#### Scenario: Cleared by accident
- **WHEN** a visitor clears the selection of all shown photos
- **THEN** one tap brings it back

### Requirement: Downloads for visitors
If the owner offers downloads, visitors SHALL be able to download a photo, all photos, or only the selected ones, several as one ZIP file. The page SHALL say how many photos and how many bytes this is, SHALL keep downloading apart from sending, and SHALL say on a phone where the file goes. Selecting for a download SHALL need no name and SHALL tell the owner nothing, if no selection is asked for.

#### Scenario: Some of the photos
- **WHEN** a visitor selects three photos and downloads the selected ones
- **THEN** the ZIP file has these three, and nothing is sent to the owner

#### Scenario: Not offered
- **WHEN** the owner offers no downloads
- **THEN** no address of the gallery gives a photo as download or a ZIP file, also not for single numbers

### Requirement: Stars and comments of visitors
If the owner allows it, visitors SHALL be able to give stars, to comment on photos and on the gallery, and to mark a place on a photo. The owner SHALL be able to answer, to close and to delete comments. Texts SHALL be shown as text only. Nothing of it SHALL change the marks of the owner.

#### Scenario: Marked place
- **WHEN** a visitor marks an area on a photo and writes "Please remove"
- **THEN** the owner sees the area on this photo, and can answer

#### Scenario: Different opinions
- **WHEN** the owner gave a photo two stars and a visitor gives it five
- **THEN** the two stars of the owner stay
