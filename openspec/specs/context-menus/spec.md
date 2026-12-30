# context-menus Specification

## Purpose
Define what a right-click shows, so that users find what they can do where they are.

## Requirements

### Requirement: Own menu instead of the menu of the browser
After logging in, a right-click SHALL show a menu of Arciva: for a photo, a project or a link what can be done with it, and elsewhere the actions of the page, the main pages, the keyboard shortcuts and the settings. Behind an open dialog no menu SHALL appear. The browser SHALL keep its menu in text fields, on selected text, when Shift is held, and in galleries for visitors.

#### Scenario: Right-click beside the photos
- **WHEN** a user right-clicks an empty place of the library
- **THEN** a menu offers to import and to select photos, and to go to the projects and the archive

#### Scenario: Right-click in a text field
- **WHEN** a user right-clicks the search field
- **THEN** the menu of the browser appears, with paste and spelling

### Requirement: Menu for the selection
The menu of a photo SHALL be for all selected photos if the photo is one of them, and SHALL say how many they are. In a project, a photo outside of the selection SHALL become the selection. In the library, the menu SHALL be for that photo alone and SHALL not change the selection.

#### Scenario: One of three selected photos
- **WHEN** three photos of a project are selected and a user right-clicks one of them and chooses four stars
- **THEN** all three have four stars and stay selected

#### Scenario: Another photo
- **WHEN** a user right-clicks a photo of a project that is not selected
- **THEN** only this photo is selected, and the menu is for it

### Requirement: Only usable entries, also reachable elsewhere
The menu SHALL only have entries that can be used at the moment, and name the shortcut of an entry if it works at that moment. Every action in it SHALL also be available without a right-click. Deleting for good and deleting a project SHALL still ask first.

#### Scenario: Paste without copied edits
- **WHEN** no edits were copied
- **THEN** the menu of a photo does not offer to paste them

#### Scenario: Video
- **WHEN** a user right-clicks a video
- **THEN** the menu offers neither to turn nor to edit it

### Requirement: Use without a mouse
The menu key and Shift + F10 SHALL open the menu of what has the focus. The arrow keys, Home, End and first letters SHALL move in it, Enter SHALL choose, and Escape SHALL close it and give the focus back. Its keys SHALL not start shortcuts of the page.

#### Scenario: Escape in the menu of the open photo
- **WHEN** a user presses Escape while the menu of the open photo in the library is shown
- **THEN** the menu closes and the photo stays open

### Requirement: Holding a finger
When the browser reports a long press with a finger on a photo in a grid, Arciva SHALL start selecting with this photo at any screen width. Neither the browser menu nor the menu of Arciva SHALL open.

#### Scenario: Long press in a project on a wide touch screen
- **WHEN** a user holds a finger on a photo in the project grid on a wide touch screen
- **THEN** that photo is selected and no menu opens

#### Scenario: Secondary click on the same screen
- **WHEN** a user right-clicks a photo in the project grid with a mouse or pen
- **THEN** the menu of the photo or its selection opens

#### Scenario: Long press in the library
- **WHEN** a user of an Android phone holds a finger on a photo of the library
- **THEN** the photo is selected and its actions appear at the bottom
