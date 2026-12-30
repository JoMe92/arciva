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

### Requirement: Add photos to the chosen gallery
Adding photos SHALL use only the selected gallery ID. A missing gallery SHALL NOT cause a new link to be created. The dialog SHALL distinguish a failed list request from an empty list and offer a retry. While sending, it SHALL keep the destination fixed and prevent closing or sending again.

#### Scenario: The chosen gallery disappears
- **WHEN** a refresh no longer lists the selected gallery, even if a different gallery has the same title
- **THEN** the dialog identifies the unavailable choice, blocks adding and lets the user choose another gallery or explicitly choose a new one

#### Scenario: The list cannot be refreshed
- **WHEN** loading the galleries fails after the user chose one
- **THEN** the dialog keeps the choice, explains the failure and offers to reload the list without sharing any photos

#### Scenario: Submit again while waiting
- **WHEN** the user submits a second time before the server answers
- **THEN** only the original request is sent, and a failure leaves the dialog open to try again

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
In the dialog, list and gallery page, the main action SHALL copy the link if others can open it. For a link limited to this computer, it SHALL put the gallery on the internet and copying the link SHALL NOT be offered. Uploads SHALL show how many photos have arrived. Only touch devices SHALL offer the share sheet. Other devices SHALL offer a message to copy with the link, its end and whether it needs a password, without the password itself.

#### Scenario: Only on this computer
- **WHEN** a gallery was made at `localhost`
- **THEN** the user reads that clients cannot open it, and the main button puts it on the internet

#### Scenario: Message with a password
- **WHEN** the user copies the message of a gallery with a password
- **THEN** the message says that the password follows separately, and does not contain it

#### Scenario: The device fails to share the link
- **WHEN** the user chooses "Send to…" and sharing fails
- **THEN** the failure is shown with "Try again" and "Copy link" for the same link, and nothing is copied automatically

#### Scenario: The user closes the share sheet
- **WHEN** the user cancels sharing a gallery link
- **THEN** the link stays available without an error or a change to the clipboard

### Requirement: Put a gallery on the internet later
The owner SHALL be able to move a gallery to the gallery host with its title, photos, end and options. The old link SHALL stop working at once. The owner SHALL be told beforehand that the link changes and visitors start anew. Earlier visitors, selections, stars, comments and messages SHALL stay marked as earlier beside new feedback, even after fetching from the host. The password SHALL stay or, for an incompatible older hash, be required again before publishing.

#### Scenario: Feedback from before
- **WHEN** visitors have selected, rated and commented photos, and the owner puts the gallery on the internet
- **THEN** the owner still sees all of it with the names, also after feedback was fetched from the gallery host, and can close and delete the comments

#### Scenario: The same name in both places
- **WHEN** a visitor from before enters the same name with the new link
- **THEN** the owner sees two visitors, and can tell which of them used the old link

#### Scenario: Selection that nobody can go on with
- **WHEN** a visitor from before had not sent the selection, or the owner wants to open one from before again
- **THEN** the gallery does not wait for this visitor, and opening it again is refused, so that a sent selection stays sent

#### Scenario: Password of an earlier version
- **WHEN** a gallery whose password was set with an earlier version is put on the internet without entering it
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

#### Scenario: The same page everywhere
- **WHEN** a visitor opens a gallery on the own server, in the desktop application or on the gallery host
- **THEN** the page looks the same and offers the same. Visitors do not load the application of the owner

#### Scenario: Other parts of the application
- **WHEN** a visitor calls any other address of the API
- **THEN** the answer is the same as without the link

#### Scenario: A submitted name or permission is pending
- **WHEN** a visitor submits a name or the owner changes download rights
- **THEN** the form keeps the submitted values until the reply and a failed request allows correction

### Requirement: First view of a gallery
After any password check, a gallery with photos SHALL show a photo that visitors can open without scrolling, even on their first visit with the instructions open.

#### Scenario: One photo
- **WHEN** a visitor opens a gallery with one photo
- **THEN** the whole photo fits in the window at its own aspect ratio, appears only once and can be selected if the owner asks for a selection. The page has no filters or group actions

#### Scenario: The first photo is the cover
- **WHEN** a visitor opens a series that starts with its cover photo
- **THEN** the visitor can open the cover directly and the series continues with the second photo

#### Scenario: Another photo is the cover
- **WHEN** the owner chooses a later photo as the cover
- **THEN** the visitor can open that cover directly and the grid below it keeps all photos in the shared order

#### Scenario: Empty filter
- **WHEN** a visitor filters the grid and no photos match
- **THEN** the empty result offers a way to show all photos again and the visitor cannot start selecting an empty set

#### Scenario: Preview unavailable
- **WHEN** the opening photo fails to load
- **THEN** the page explains the failure and offers a retry

### Requirement: Open photo for visitors
On phones and computers the viewer SHALL show the position in the filtered photos and only the sender name entered for visitors, if any. It SHALL offer a button for each available direction as well as swiping and the arrow keys. Each star SHALL have a touch target of at least 44 × 44 CSS pixels.

#### Scenario: Through a filtered gallery on a phone
- **WHEN** a visitor opens the second of three filtered photos and taps the next arrow
- **THEN** the third photo opens with a previous arrow and no next arrow

#### Scenario: Only the photo
- **WHEN** a visitor taps the photo, chooses "Only the photo" or presses F outside a text field
- **THEN** the photo fills the viewer, focus stays visible in the viewer and hidden controls cannot be reached by touch, keyboard or screen reader
- **AND** swiping or using the arrow keys keeps the controls hidden on the next photo
- **AND** a tap or click on the photo, F, Escape or Tab restores the controls without leaving the photo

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

### Requirement: Editing password protection
When editing a protected gallery, the owner SHALL have separate choices to keep, replace or remove the password. Keeping it SHALL be the default. Only an explicit removal confirmed on saving SHALL disable protection.

#### Scenario: Keep the password
- **WHEN** the owner saves other changes with Keep selected, even after typing a replacement
- **THEN** the request omits `password` and visitors still need the existing password

#### Scenario: Replace the password
- **WHEN** the owner chooses Replace
- **THEN** saving requires at least 8 characters after trimming leading and trailing whitespace, and the request sends the trimmed password
- **AND** the server rejects a password made up of whitespace alone without changing access

#### Scenario: Remove the password
- **WHEN** the owner chooses Remove
- **THEN** the dialog explains that anyone who can open the link will see the photos without a password
- **AND** only confirming with Save and remove password sends `password` as an empty string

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

#### Scenario: Message with the selection
- **WHEN** a visitor writes a message and closes the dialog before sending
- **THEN** reopening the dialog on the same page restores the message. It is read-only while sending and editable again if sending fails

#### Scenario: A choice is still being saved
- **WHEN** a visitor selects a second photo while the first is already saved
- **THEN** both photos count at once and sending stays disabled until the server confirms the second photo
- **AND** if the visitor changes the selection or stars again in the meantime, the latest choices stay visible through earlier replies and gallery refreshes, and sending waits for those changes too

#### Scenario: Saving a choice fails
- **WHEN** a change to one photo or several cannot be confirmed
- **THEN** the active view, including an open photo, shows the error and offers a retry when possible
- **AND** the visitor cannot send an earlier selection while the change is unresolved, and a retry preserves later choices

#### Scenario: Only comments
- **WHEN** a visitor has written comments or given stars but selected no photo
- **THEN** the selection can be sent, and the page says that comments and stars have arrived already

#### Scenario: Not asked for
- **WHEN** the owner did not ask for a selection, or the visitor has not entered the password
- **THEN** no selection is kept

#### Scenario: New for the owner
- **WHEN** a visitor has sent a selection, and the owner opens any page of the application
- **THEN** the library in the navigation and the gallery are marked, until the owner has seen the full gallery overview, even if the selection has no photos

### Requirement: Help for visitors
The page SHALL say in a few steps what a visitor can do, only for what the owner allows. It SHALL be possible to close this and to open it again. The text SHALL say whether something has to be sent.

#### Scenario: Selection asked for
- **WHEN** a visitor opens a gallery with a selection for the first time
- **THEN** the steps say how to select, what an open photo offers, and which button sends

#### Scenario: Only comments allowed
- **WHEN** the owner asks for no selection but allows comments
- **THEN** the page says that they arrive at once, and offers nothing to send

### Requirement: Selecting many photos
In a gallery with several photos, visitors SHALL be able to enter a mode where tapping anywhere on a photo selects it, to select all shown photos and to take that back. On a computer, Shift SHALL select a range, and the space bar SHALL select the open photo. Many photos SHALL be one request, which changes all of them or none, and SHALL keep their stars.

#### Scenario: All photos with comments
- **WHEN** a visitor shows only photos with comments and selects all
- **THEN** only these are selected, and the number on the button said how many

#### Scenario: Cleared by accident
- **WHEN** a visitor clears the selection of all shown photos
- **THEN** one tap brings it back

### Requirement: Downloads for visitors
If the owner offers downloads, visitors SHALL be able to download a photo, all photos, or only the selected ones, several as one ZIP file. The page SHALL say how many photos and how many bytes this is, SHALL keep downloading apart from sending, and SHALL say on a phone where the file goes. Selecting for a download SHALL need no name and SHALL tell the owner nothing, if no selection is asked for.

#### Scenario: One finished photo
- **WHEN** the owner offers a download of the only photo and asks for no selection
- **THEN** the visitor can download that file directly without making a selection or opening a ZIP file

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

### Requirement: Drafts in the open gallery
The visitor page SHALL keep unfinished comments and their marks in memory for each photo, separate from the comment on the whole gallery and the message with the selection. Drafts SHALL NOT be stored across page loads or sent without the visitor asking.

#### Scenario: Return to a photo
- **WHEN** a visitor writes a comment and marks a place, then changes photos, closes the comments or returns to the grid
- **THEN** reopening the comments on that photo restores the text and mark together. Neither appears on another photo

#### Scenario: Late confirmation
- **WHEN** a comment arrives after the visitor has moved on or edited the draft
- **THEN** only the unchanged draft that was sent is cleared. Newer text and marks stay

#### Scenario: Failed comment
- **WHEN** sending fails while a different photo is open
- **THEN** the original photo shows the error, text and mark when the visitor returns and can send again

#### Scenario: Delete a comment or reply
- **WHEN** the owner chooses to delete a comment or reply about a photo or the whole gallery, or a visitor takes back their own open comment
- **THEN** the gallery SHALL ask at that item before deleting it, say what will be lost for good, including any mark, and focus "Keep"
- **AND** "Keep" sends no request. Only confirmation deletes the chosen item. If the request fails, the item stays and the person can try again.

### Requirement: Client comments while editing
The owner SHALL be able to read a photo's comments in a project, answer in the corresponding gallery, and close or reopen a visitor's comment. This SHALL work for local and hosted galleries, including earlier comments kept after a move. Answers SHALL belong to the current link. Neither loading the comments nor showing marks SHALL change any edits, ratings or picks.

#### Scenario: Several galleries
- **WHEN** a photo has comments from two galleries and the photographer answers in one
- **THEN** only that gallery receives the answer, even if the visitors or comments have identical names or numbers

#### Scenario: Mark on an earlier copy
- **WHEN** a visitor marks a place on a copy and the photographer recrops, mirrors or turns the photo, even if the gallery has since been updated
- **THEN** the mark follows the same place in the editor and can be hidden, and the comment says when the place is outside the crop

#### Scenario: Older gallery with no recorded crop
- **WHEN** Arciva cannot establish where an older mark belongs
- **THEN** the text stays readable and a message explains why the editor cannot show the mark

#### Scenario: Private framing
- **WHEN** a gallery is published
- **THEN** only the owner's server keeps the crop and turn used for mapping marks, and neither visitors nor the host receive them

### Requirement: In-app notice for client feedback
A new visitor comment, a submitted selection or a new or changed positive visitor rating SHALL mark the owner's gallery as having news. The application SHALL count galleries with news, including the relevant ones in an open project. Reading a filtered summary SHALL preserve the notice. Displaying the gallery feedback overview on the unfiltered gallery page SHALL acknowledge the displayed state independently of comment completion.

#### Scenario: Stars without a selection
- **WHEN** a visitor rates three photos in a hosted gallery without sending a selection and the owner's server receives the ratings
- **THEN** the owner sees one gallery with new feedback and can open its rated photos

#### Scenario: Repeated snapshot
- **WHEN** the owner acknowledges a gallery and a later synchronization contains the same ratings and no other new feedback
- **THEN** the gallery stays acknowledged and any open requests stay open

#### Scenario: Selection without ratings
- **WHEN** a selection request succeeds but the feedback overview fails to load
- **THEN** the notice for a new rating remains until the owner sees the overview

#### Scenario: Feedback arrives during review
- **WHEN** an acknowledgement of an older overview arrives after another visitor comment
- **THEN** the newer feedback stays marked as new

#### Scenario: Rating withdrawn
- **WHEN** the only change after acknowledgement is a visitor clearing their rating
- **THEN** the rating disappears from results and no new notice is raised

### Requirement: Review from an owned gallery
The owner SHALL be able to review feedback by visitor, rating, selection, comment, marked place and status in a gallery, and take this scope into a project containing the photos. The owner SHALL see separate ratings, the intended audience of an answer and the distinction between earlier and current visitors. Photo filters SHALL exclude messages to the gallery as a whole and the owner's replies.

#### Scenario: No project
- **WHEN** the owner shared photos from the library without any project
- **THEN** ratings and marked comments are available in the gallery without creating a project
- **AND** comparing personal stars requires a project

#### Scenario: From the gallery to a project
- **WHEN** the owner opens a matching comment in a project from a gallery
- **THEN** the project opens the same file with the gallery and visitor criteria and identifies the matching comment

#### Scenario: Another account
- **WHEN** another account requests any of these results or tries to acknowledge the gallery
- **THEN** the request reveals no gallery, visitor, photo, rating, comment or count and changes nothing

### Requirement: Identify the photo a visitor reviewed
The visitor page SHALL send the displayed photo version with single-photo ratings and photo comments. The gallery SHALL reject stale input, let visitors review the new photo before trying again, and keep the recorded version of earlier ratings and comments separate from the current photo version. The owner SHALL see the recorded version when known.

#### Scenario: The owner updates a photo in another window
- **WHEN** a visitor comments on version 1 after the gallery has switched to version 2
- **THEN** the comment is refused with status 412 and the visitor can review version 2 before submitting again
- **AND** an earlier rating on version 1 still belongs to version 1

#### Scenario: An unfinished mark belongs to the previous copy
- **WHEN** a refresh replaces the photo while a visitor has an unsent mark
- **THEN** the text stays in the draft and the mark is hidden on the new photo
- **AND** the visitor must remove the old mark before sending, and can mark the new photo
