## ADDED Requirements

### Requirement: Galleries in a project
A user SHALL be able to collect photos of a project in galleries. A gallery SHALL be a draft that only its owner sees, until it is published. Its photos SHALL show the ratings and edits of the project. Photos SHALL be added, removed and ordered at any time.

#### Scenario: 30 of 100
- **WHEN** a user selects 30 photos of a project and adds them to a new gallery
- **THEN** the project shows the gallery with these 30 photos, and no link exists

#### Scenario: Photo removed from the project
- **WHEN** a photo of a published gallery is removed from the project
- **THEN** visitors do not see it any more

### Requirement: Update of a published gallery
Changes after publishing SHALL stay private until the owner updates the gallery. The link, the numbers of the photos and the feedback SHALL stay, and feedback SHALL name the version it was given for.

#### Scenario: Retouched photo
- **WHEN** the owner edits a photo with a comment and updates the gallery
- **THEN** visitors see the new version under the same link, and the comment is still at this photo

### Requirement: Comments and marks
If the owner allows it, visitors SHALL be able to comment on photos and on the gallery, and to mark a place on a photo with a point, an area, an arrow or a line. The owner SHALL be able to answer, to close and to delete comments. Texts SHALL be shown as text only.

#### Scenario: Marked place
- **WHEN** a visitor marks an area on a photo and writes "Please remove"
- **THEN** the owner sees the area on the photo in the project, also while editing it, and can answer

#### Scenario: Photo was cropped since
- **WHEN** the owner has cropped the photo after the comment
- **THEN** the mark is at the same place of the picture, or the owner reads that it is outside

### Requirement: Feedback of clients stays apart
Selections, stars and comments of visitors SHALL be shown on the photos in the project and SHALL be usable as filters. They SHALL NOT change the owner's marks unless the owner takes them over, and SHALL NOT be written into files.

#### Scenario: Different opinions
- **WHEN** the owner gave a photo two stars and a visitor gives it five
- **THEN** the owner's two stars stay, and the five of the visitor are shown beside them

### Requirement: Embedded galleries
The owner SHALL be able to create a separate link for named websites, which shows a gallery without a password for looking only. It SHALL NOT tell the link of the client. All other pages SHALL refuse to be shown in a frame.

#### Scenario: Other website
- **WHEN** a website that the owner has not named embeds the gallery
- **THEN** the browser does not show it

#### Scenario: Visitor of the website
- **WHEN** somebody reads the source of a website with an embedded gallery
- **THEN** no address in it gives access to comments, selections or downloads

## MODIFIED Requirements

### Requirement: Copies without private data
A gallery SHALL contain its own copies of the photos, with the edits they had when it was published or last updated, and a long edge of at most 2048 px. If the owner offers downloads in full size, it SHALL also contain edited copies in full size. The copies SHALL contain no metadata, neither place nor camera, and the gallery SHALL NOT tell the file names of the originals.

#### Scenario: Photo with a place
- **WHEN** a photo with GPS data is part of a gallery
- **THEN** no file that a visitor can load contains the place

#### Scenario: Later edits
- **WHEN** the owner edits a photo after the gallery was published
- **THEN** the gallery shows the photo as it was, until the owner updates it

### Requirement: Visitors see only the gallery
A gallery SHALL be open to everybody who has its link, without a login. The link SHALL be too long to be guessed, and SHALL give access to nothing but the copies in this gallery.

#### Scenario: Visitor
- **WHEN** somebody without an account opens the link
- **THEN** the photos are shown, without a login, and without the name of the owner unless the owner has given one

#### Scenario: Other parts of the application
- **WHEN** a visitor calls any other address of the API
- **THEN** the answer is the same as without the link

### Requirement: Selection by visitors
If the owner asks for it, visitors SHALL be able to choose and to rate photos of a gallery under a name they enter, and to send their selection with a message. Each visitor SHALL have their own selection. After it was sent, it SHALL NOT change until the owner opens it again. Only the owner SHALL see which photos of the library were chosen.

#### Scenario: Client chooses
- **WHEN** a visitor chooses two photos, comments on a third one and sends the selection
- **THEN** the owner sees the two photos, the comment and the name, and can mark the two as picks in their project or collect them in a new one

#### Scenario: Two visitors
- **WHEN** two visitors choose different photos
- **THEN** neither changes the selection of the other, and the owner sees both together or one alone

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

### Requirement: The owner stays in control
The owner SHALL see all own galleries with their links, and SHALL be able to change title, end, password and downloads, and to delete a gallery. The owner SHALL see how often a gallery was opened and when last. The link SHALL stop working at once when the gallery is deleted or has ended, also for single photos. On a gallery host, deleting SHALL take effect as soon as the host can be reached, and Arciva SHALL say so until then.

#### Scenario: Delete
- **WHEN** the owner deletes a gallery
- **THEN** its link and the addresses of its photos do not work any more, and its copies are deleted

#### Scenario: Ended
- **WHEN** a gallery has ended
- **THEN** its copies are deleted, and the owner can publish it again from the draft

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
