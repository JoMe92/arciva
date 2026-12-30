# photo-grid Specification

## Purpose
Define how grids of photos keep their place and how large their thumbnails are, in the library, the trash and projects.

## Requirements

### Requirement: Keep the place when the layout changes
A grid of photos SHALL keep the photo at the top of the screen there when its columns or rows change. Returning to the previous layout without scrolling SHALL restore the previous view.

#### Scenario: Turn the phone
- **WHEN** a user has scrolled to a photo in a list of 5,000 photos and turns the phone
- **THEN** this photo is on the screen, and turning back shows the same photos as before

#### Scenario: Grid and list
- **WHEN** a user changes the library from grid to list, or the size of the thumbnails
- **THEN** the photo that was at the top is still on the screen

### Requirement: Return to the last photo
Leaving an open photo SHALL show this photo in the grid. The grid MUST NOT move if the photo is already completely visible.

#### Scenario: Swipe through photos
- **WHEN** a user opens a photo, swipes 30 photos further and goes back to the grid
- **THEN** the grid shows the last photo

### Requirement: Return to a list
The library SHALL return with the source, search, filters and place that it had, and a project with its place, when the user comes back within five minutes. Logging out MUST forget them.

#### Scenario: Project and back
- **WHEN** a user filters the library, scrolls down, opens a project and goes back
- **THEN** the library shows the same photos as before

### Requirement: Thumbnail size on phones
On compact screens, a pinch on a grid SHALL change the number of columns, at least two, and keep the photo between the fingers in its row on the screen. The settings SHALL offer small, medium and large thumbnails for everybody who cannot pinch. Library, trash and projects SHALL share the size, also after a restart.

#### Scenario: Skim
- **WHEN** a user pinches two fingers together on the library at 390 px width
- **THEN** it shows more photos per row, and so does the next project

#### Scenario: Without gestures
- **WHEN** a user chooses large thumbnails in the settings at 390 px width
- **THEN** library and projects show two photos per row

### Requirement: Stacks
A user SHALL be able to put photos of a project on a stack, choose the photo on top, and dissolve the stack. A closed stack SHALL show only the photo on top with the number of photos, and actions SHALL apply only to this photo. The files of a RAW and JPEG pair MUST stay in the same stack. Stacks SHALL be stored for each project, and MUST NOT be visible to other accounts.

#### Scenario: Stack a series
- **WHEN** a user selects three photos and stacks them
- **THEN** the grid shows one of them with the number 3, also after a reload

#### Scenario: Open a stack
- **WHEN** a user clicks the number
- **THEN** the other photos of the stack stand next to the photo on top

#### Scenario: Photos from another stack
- **WHEN** a user stacks a photo that is in another stack
- **THEN** it leaves that stack, and the photos left there stay together if there are at least two

#### Scenario: Photo on top is removed
- **WHEN** the photo on top is removed from the project
- **THEN** another photo of the stack is on top

### Requirement: Hidden rejects are explained
While rejected photos are hidden and no filter is set, the grid SHALL say how many are hidden and offer to show them.

#### Scenario: Four of 41 photos are rejected
- **WHEN** a user opens the grid of this project
- **THEN** it says "37 photos · 4 rejected hidden" with a button to show them

### Requirement: The whole tile is one target
A click on the name below a photo SHALL do the same as a click on the photo.

#### Scenario: Click on the name
- **WHEN** a user clicks the file name of a photo in the grid
- **THEN** the photo is selected

### Requirement: Select with a circle
On wide screens, a photo of a project and of the library SHALL show a circle below the mouse that selects it, also while a click would open the photo. Selected photos SHALL look the same in both: a mark in the circle and a frame. On phones, the circles SHALL appear once the user has chosen to select.

#### Scenario: Two photos of a project
- **WHEN** a user clicks a photo and then the circle of another one
- **THEN** both are selected, and the bar below says so

#### Scenario: Begin in the library
- **WHEN** a user clicks the circle of a photo in the library
- **THEN** the photo is selected instead of opened, and the actions for selected photos appear

### Requirement: Open a project where it was left
A project SHALL open as a grid the first time. Later, it SHALL show the view and the photo that were shown last on this device. A link to a certain photo comes first. Logging out MUST forget it.

#### Scenario: Continue the next day
- **WHEN** a user leaves a project of 500 photos at photo 128 in the detail view and opens it the next day
- **THEN** photo 128 is open in the detail view

### Requirement: Progress while choosing
Below an open photo, the project SHALL show its position, the number of photos, and how many of them are picked. Compact screens show it in the header.

#### Scenario: After 41 picks
- **WHEN** a user opens photo 128 of 500, of which 41 are picked
- **THEN** it says "128 of 500 · 41 picked"

### Requirement: Name of the format
A photo SHALL be labelled with the format of its file, in the grid as in the details.

#### Scenario: Other formats than JPEG
- **WHEN** a project contains a PNG, a TIFF and a WebP file
- **THEN** their labels say PNG, TIFF and WebP

### Requirement: Photos that are loading
While its image loads, a photo in the grid of a project, in the library and in the film strip SHALL show a quiet area without movement at its place. If a grid shows photos whole and their size is known, the area SHALL have the shape of the photo. The tile MUST NOT change its size when the image arrives. An image that the browser had already SHALL appear without a transition, and any other one SHALL fade in, unless the system asks for reduced motion.

#### Scenario: Scroll on
- **WHEN** a user scrolls through a project of 10,000 photos
- **THEN** the images are requested before their tiles are on the screen, most of them where the user is heading

#### Scenario: Slow network
- **WHEN** a landscape photo in a project comes on the screen before its image has arrived
- **THEN** its tile shows an area in landscape format, and the image fades in at the same place

#### Scenario: Scroll back
- **WHEN** a user returns to photos that were on the screen a moment ago
- **THEN** they are there without fading in

### Requirement: Only images that are still needed
The system SHALL load the images nearest to the screen first, wherever the user is by then, and SHALL NOT request the image of a tile that has left the grid before its turn. While a grid moves too fast to look at photos, it SHALL NOT request images of new tiles, and images that are on the screen SHALL stay. Already at a lower speed, it SHALL put off drawing the edits of new tiles, and show edits that were drawn before.

#### Scenario: Pull the handle
- **WHEN** a user pulls the handle for dates across thousands of photos and lets go
- **THEN** the photos on the screen are the next to load, then those around them, and none of those on the way

#### Scenario: Busy server
- **WHEN** a user scrolls on while the server is busy with an import and needs longer for each image than usual
- **THEN** the images on the screen come next, and not those that were passed

#### Scenario: Slower again
- **WHEN** a fast movement slows down
- **THEN** the grid requests images before it stands still

#### Scenario: Edited photos
- **WHEN** a user scrolls fast through a project whose photos are all edited
- **THEN** the grid shows the images without their edits, and draws the edits as soon as it is slower

### Requirement: Bounded preview work
The grid SHALL choose derivatives by their real width and the size of the
displayed photo. It SHALL limit pixels being decoded separately from transfers
and bound the addresses it remembers for the current account.

#### Scenario: Portrait in a square
- **WHEN** the same portrait is shown whole and filling a square
- **THEN** the whole portrait needs fewer pixels across than the one cropped to fill it

#### Scenario: Return after a jump
- **WHEN** several pictures arrive together while the list moves
- **THEN** the next available decode capacity goes to tiles still on screen before the reserve

#### Scenario: Another account
- **WHEN** another person signs in on the same device
- **THEN** no photo address remembered for the previous account counts as already shown
