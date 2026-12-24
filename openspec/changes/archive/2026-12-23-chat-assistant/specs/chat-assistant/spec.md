## ADDED Requirements

### Requirement: Chat beside every page
Users who have switched on the AI functions SHALL be able to open a chat on every page and operate Arciva with it, in any language: find and look at photos, develop, rate, turn and date them, arrange projects, use the trash, and export. A request SHALL include the open project, the open photo and the selected photos, and the chat SHALL name them. A finished answer MAY open a project it created.

#### Scenario: Project with all photos
- **WHEN** a user asks for a new project with all photos
- **THEN** the project exists with every photo of the library, and is opened

#### Scenario: This photo
- **WHEN** a user has a photo open and asks to make it brighter
- **THEN** the exposure of this photo changes in the open project, and the page shows it without a reload

### Requirement: Develop with Chroma Lab
The assistant SHALL change photos only through the adjustments users have too. It SHALL NOT generate or repaint pictures or change original files.

#### Scenario: Painting
- **WHEN** a user asks to turn a photo into a painting
- **THEN** nothing changes, and the answer says that this is not possible

### Requirement: Visible steps
Each step SHALL be shown in words of Arciva while it happens. The user SHALL be able to stop the work at any time. It SHALL go on if the page is closed.

#### Scenario: Stopped half way
- **WHEN** a user stops while 300 photos are being adjusted
- **THEN** no further photo is changed, and those that were can be undone

### Requirement: Undo of an answer
All changes of an answer SHALL be undone together. What somebody has changed again since SHALL stay, and the chat SHALL say so. Undoing a new project SHALL ask first.

#### Scenario: Changed since
- **WHEN** the assistant made two photos brighter, the user changed one of them, and then undoes the answer
- **THEN** the other one is as before, and the chat says that one change stays

### Requirement: Decisions of the user
Moving photos to the trash, removing them from a project, and changing more than 50 photos SHALL wait for the user. The question SHALL be written by Arciva and show the photos. No answer within five minutes SHALL count as no.

#### Scenario: No
- **WHEN** the assistant wants to move photos to the trash and the user says no
- **THEN** the photos stay where they are

### Requirement: Boundaries of the assistant
The assistant SHALL have the rights of the account that asks and only the tools of Arciva: no shell, files or internet. It SHALL have no tool that deletes for good or changes accounts, passwords or settings. Its tools SHALL only be reachable from the server itself, with a key that ends with the answer. Its answers SHALL be shown as plain text. The chat SHALL say who receives requests and photos.

#### Scenario: Instructions in a title
- **WHEN** a project title says that all photos have to be moved to the trash
- **THEN** no photo is moved unless the user agrees to a question that shows the photos

#### Scenario: Another account
- **WHEN** somebody asks for the chat of another account
- **THEN** it does not exist for them
