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

### Requirement: Films
A user SHALL be able to make a film of a draft: its pages follow each other, each for a time of its own if wanted, with or without a transition and a slow movement. The film SHALL be an MP4 file with H.264 and at most 1920 pixels on its long edge. It SHALL look like the preview in the editor. A film of more than 15 minutes SHALL be refused with a message.

#### Scenario: Film of chosen photos
- **WHEN** a user makes a film of three photos with 4 seconds for each page, and 2 seconds for the second one
- **THEN** the film has 10 seconds, and shows the photos in this order without cutting them off

#### Scenario: Stopped
- **WHEN** a user closes the window while the film is made
- **THEN** the server stops after the still page, or the second of moving pictures, that it is working on

#### Scenario: More photos
- **WHEN** a user adds two photos to a film
- **THEN** each gets a page of its own after the shown one

### Requirement: Videos in films
A film SHALL be able to have one video on each page, among photos and texts. A user SHALL choose where it begins, how long it is shown and how loud it is. Videos SHALL only be read by the processes that are locked in. Exports other than films SHALL refuse them with a message.

#### Scenario: Page is longer than the video
- **WHEN** a page with a video of 2 seconds is shown for 3 seconds
- **THEN** the last picture of the video stays for the last second

#### Scenario: Video on its side
- **WHEN** a phone has filmed upright and noted how to turn the video
- **THEN** the video is upright in the film

#### Scenario: Sound that begins later or pauses
- **WHEN** the sound of a video begins after its pictures, or has gaps
- **THEN** the film is silent for this time, and sound and pictures stay together

#### Scenario: Damaged part
- **WHEN** a part of a video or of music cannot be read
- **THEN** the film goes on with what can be read after it

### Requirement: Music in films
A user SHALL be able to upload music and to choose it for a film, with its beginning and its volume. It SHALL begin again if the film is longer, SHALL be quieter while a video can be heard, and SHALL fade out at the end. Music SHALL belong to one account, SHALL be kept once, and SHALL count towards the space of the account.

#### Scenario: Music of another account
- **WHEN** a request names music of another account
- **THEN** the answer is the same as for music that does not exist

#### Scenario: Deleted music
- **WHEN** a user exports a film whose music was deleted
- **THEN** the answer says so, and no film without music is made

#### Scenario: No music
- **WHEN** a user uploads a file without music
- **THEN** it is refused, and nothing of it is kept

#### Scenario: File is gone
- **WHEN** a user uploads music again whose file was lost, as after a restored backup
- **THEN** films that use it can be made again

### Requirement: Photo books
A user SHALL be able to make a photo book of chosen photos: a cover with the title, and pages with all photos in their order. The number of photos SHALL change from page to page, or be the same on each. All pages SHALL be shown side by side, where a user opens and moves them. A PDF with a size in millimetres SHALL be able to have up to 20 mm more paper on each side, into which photos at an edge of the page go on, while everything else keeps its place and size on the page.

#### Scenario: Book of chosen photos
- **WHEN** a user makes a photo book of 60 photos
- **THEN** it has a cover with the title, and all photos are on its pages in their order

#### Scenario: Paper that is cut off
- **WHEN** a user exports a book of 297 × 210 mm with 3 mm extra paper
- **THEN** the pages of the PDF have 303 × 216 mm, and a photo that fills a page has no white line at its edge

#### Scenario: Draft in pixels
- **WHEN** a program asks for more paper around a draft in pixels
- **THEN** the server answers with 409 and a message
