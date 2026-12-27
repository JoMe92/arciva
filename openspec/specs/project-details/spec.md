# project-details Specification

## Purpose
Create a project quickly, also from photos of another project, and change its name, description, client and tags without losing anything.

## Requirements

### Requirement: Create a project with its name
Creating a project SHALL only ask for a name at first. Description, client and tags SHALL be available on request.

#### Scenario: Phone
- **WHEN** a user opens "New project" at 360×640 or 844×390
- **THEN** the name, the way to the details and the button to create the project are visible without scrolling

#### Scenario: Keyboard
- **WHEN** a user types a name and presses Enter
- **THEN** the project is created and opened

#### Scenario: Details
- **WHEN** a user opens the details and fills them in
- **THEN** the new project has this description, client and these tags

### Requirement: From a project to another project
A project SHALL add its open or selected photos to another project of the user, or to a new one with name, description, client and tags, from the menu of the photos and from a right-click. The photos SHALL stay in the first project unless the user chooses to remove them from it, which one undo SHALL take back. Both files of a RAW and JPEG pair SHALL go together. Afterwards the user SHALL be asked whether to open the other project or to stay.

#### Scenario: New project from a month
- **WHEN** a user selects the 312 photos of August, chooses "New project from 312 photos…" and enters a name
- **THEN** the project is created with these photos, and the user chooses between opening it and staying

#### Scenario: Existing project
- **WHEN** a user selects 3 photos, chooses "Add 3 photos to project…" and picks a project
- **THEN** the photos are in both projects

#### Scenario: Move
- **WHEN** a user ticks to remove the photos from the project they are in
- **THEN** the photos are in the other project only, and "Undo" brings them back into the first one

#### Scenario: Ratings and edits
- **WHEN** the user keeps ratings and edits
- **THEN** the photos have the ratings and edits of the first project in the other one, also those that were not saved yet

#### Scenario: Photo already there
- **WHEN** the other project contains some of the photos already
- **THEN** these stay there as they are, and the others are added

#### Scenario: Adding fails
- **WHEN** a new project was created but the photos could not be added to it
- **THEN** the dialog says so and keeps what was typed, and trying again does not create a second project

#### Scenario: Phone
- **WHEN** photos are selected on a phone
- **THEN** both actions are under "More" at the bottom of the screen

### Requirement: Nothing typed is lost
The dialogs for projects SHALL keep what was typed if saving fails, and SHALL say why in the dialog.

#### Scenario: No connection
- **WHEN** creating a project fails
- **THEN** the dialog shows the reason and the name is still there

#### Scenario: Panel of the project
- **WHEN** a user changes the description in the panel of the project and the server refuses it
- **THEN** the text stays in the field, the panel says that it is not saved yet, and "Try again" sends it again

#### Scenario: Tag without "Add"
- **WHEN** a user types a tag and closes the dialog without adding it first
- **THEN** the project has the tag

### Requirement: Project settings save by themselves
Changes in the settings of a project SHALL be saved shortly after they are made and when the dialog is closed, as in the panel of the project. The dialog SHALL say when they are saved. If something did not arrive, it MUST stay open, unless the user discards the changes.

#### Scenario: Close at once
- **WHEN** a user changes the name of a project and closes the settings immediately
- **THEN** the project has the new name

#### Scenario: Delete after a new name
- **WHEN** a user changes the name of a project and chooses "Delete…" in the same dialog
- **THEN** the name is saved first, and the question before deleting asks for the new name

### Requirement: Menu of a project
The three dots on the tile of a project SHALL open the same menu as a right-click: open it, its settings, archive, backup and delete.

#### Scenario: Archive on a phone
- **WHEN** a user taps the three dots of a project and then "Archive"
- **THEN** the project is in the archive, and a message offers to undo it

### Requirement: Reachable project settings
The buttons and tags in the settings of a project SHALL have a touch area at least 44 px high on touch screens.

#### Scenario: Archive on a phone
- **WHEN** a user opens the settings of a project at 360×640
- **THEN** archive, delete and done are visible and at least 44 px high

### Requirement: Choose the cover
A user SHALL be able to choose the cover of a project from its preview images on every device.

#### Scenario: Phone
- **WHEN** a user opens the settings of a project on a phone and taps another preview image
- **THEN** this image is marked as cover, and the tile of the project shows it
