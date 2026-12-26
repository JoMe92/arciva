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

### Requirement: Marks while editing
Marks of visitors SHALL be shown over the photo in the project, also while it is edited, and SHALL stay at the same place of the picture after a new crop or turn.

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
