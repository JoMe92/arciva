## ADDED Requirements

### Requirement: Drafts
A user SHALL be able to save collages and posts as drafts and to change them later, on every device. A draft SHALL name photos of the library and SHALL never change them.

#### Scenario: Photo gets new edits
- **WHEN** a photo in a draft is edited afterwards
- **THEN** the draft shows and exports it with the new edits

#### Scenario: Photo is in the trash
- **WHEN** a photo in a draft is moved to the trash
- **THEN** its place stays empty, and the export says that a photo is missing instead of leaving it out

#### Scenario: Changed on two devices
- **WHEN** a device saves a draft that another device changed meanwhile
- **THEN** the answer is an error, and the draft of the other device stays as it is

#### Scenario: Draft of another account
- **WHEN** a request names a draft of another account
- **THEN** the answer is the same as for a draft that does not exist

### Requirement: Exact positions
Photos and texts SHALL lie at exact positions in millimetres or pixels, SHALL be able to overlap and to go beyond the page, and what is free SHALL show the background. The exported file SHALL have the same positions as the draft.

#### Scenario: White space
- **WHEN** a photo of 100 by 100 pixels lies 50 pixels from the left of a page with 200 pixels
- **THEN** 50 pixels on each side of it have the color of the background

#### Scenario: Text
- **WHEN** a text is exported
- **THEN** its lines break only where the user broke them

### Requirement: Finished pages
A draft SHALL be exported as JPEG, PNG or PDF. Pages in millimetres SHALL have 300 dpi, except very large ones, and pages in pixels exactly their size. Several images SHALL come as one archive, and no file SHALL contain metadata of the photos.

#### Scenario: Page of 100 by 150 millimetres
- **WHEN** it is exported as JPEG
- **THEN** the image has 1181 by 1772 pixels

### Requirement: Trash for drafts
A deleted draft SHALL be restorable until the time for the trash is over, and SHALL then be deleted for good.

#### Scenario: Undo
- **WHEN** a user deletes a draft and takes it back
- **THEN** it is as it was before

### Requirement: Editor
A user SHALL be able to start a draft from chosen photos, to move and resize photos and texts with a finger, a mouse, the keyboard and by entering numbers, and to undo every change. The page in the editor SHALL look like the exported file.

#### Scenario: Post with several images
- **WHEN** a user chooses three photos, the format 4:5 and one photo on a page
- **THEN** the draft has three pages, and its export has three images in this order

#### Scenario: White space
- **WHEN** a user sets the white space around the photos to 10 %
- **THEN** all photos of the page lie in rows, 10 % of the short side away from its edges

#### Scenario: Phone
- **WHEN** a user opens a draft on a phone
- **THEN** the page and its settings are both visible, in portrait and in landscape

### Requirement: Drafts save themselves
The editor SHALL save changes without a button, also when it is closed, and SHALL say when something could not be saved.

#### Scenario: Changed on another device
- **WHEN** the draft was changed on another device meanwhile
- **THEN** the user can keep the own version as a copy or open the other one
