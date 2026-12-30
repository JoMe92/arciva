# keyboard-shortcuts Specification

## Purpose
Define the shortcuts that work on more than one page, and how users find them. The shortcuts for working on photos are described with the features they belong to.

## Requirements

### Requirement: List of shortcuts
`?` SHALL show the shortcuts of the current page and those that work everywhere. The list and the keyboard guide SHALL give the same keys for each page and tool, with any focus needed for the action. The list SHALL omit keys for unavailable features.

#### Scenario: Shortcuts of the library
- **WHEN** a user presses `?` in the library
- **THEN** a dialog lists the keys of the library, of the open photo and of every page

#### Scenario: Projects and archive
- **WHEN** a user opens the list on the projects page and then in the archive
- **THEN** both lists show `/` for search, and only the projects page shows `N` for a new project

#### Scenario: Film in a project
- **WHEN** a user opens the list in a project
- **THEN** it shows `N` for film development only when the tool is available for the photo, including a developed scan with analog tools switched off

#### Scenario: Assistant and panels
- **WHEN** a user opens the list with AI functions switched off
- **THEN** the list omits the assistant key and its divider
- **AND** in a compact layout the list omits the keys for resizing side panels and the assistant even when AI functions are on

#### Scenario: Lines and handles
- **WHEN** a user looks up how to change lines or a mask in a project
- **THEN** both lists explain how Tab reaches the handles, how the arrow keys move them and how Shift changes the step
- **AND** Delete removes a line when its end has the focus, and is not listed for a mask handle

#### Scenario: Sorting out one by one
- **WHEN** a user looks up the keys for sorting out one by one
- **THEN** both lists show Down and Delete for moving a photo to the trash, and Escape for returning to the groups

### Requirement: Going to a page
Shift + P, Shift + L and Shift + A SHALL open the projects, the library and the archive from every page.

#### Scenario: From a project to the library
- **WHEN** a user presses Shift + L in a project
- **THEN** the library opens

### Requirement: Shortcuts do not get in the way
Shortcuts without Ctrl SHALL do nothing while the user writes. The shortcuts for pages, for `/`, `N`, `E`, `I` and `L` SHALL do nothing while a dialog or a menu is open. Escape in a slider value or a menu SHALL affect only that control. Delete SHALL NOT remove photos from a project while a field or slider has focus, a menu or dialog is open, or a tool is active on the photo.

#### Scenario: Name of a project
- **WHEN** a user types a capital L in the name of a project
- **THEN** the page does not change

#### Scenario: Menu over a tool
- **WHEN** a user opens a menu while cropping or drawing perspective lines and presses Escape
- **THEN** only the menu closes and focus returns to its button

#### Scenario: Delete while editing
- **WHEN** a user presses Delete on a slider reached with Tab
- **THEN** the selected photos stay in the project
- **AND** pressing Delete on the end of a perspective line removes only that line

### Requirement: Same key for the same action
`E` SHALL export, `I` SHALL show the info, `R` SHALL turn, and `/` SHALL go to the search wherever the page has it. `N` SHALL create a project on the projects page.

#### Scenario: Search in a project
- **WHEN** the project grid has focus and the user presses `/`
- **THEN** the filters open with the focus in the photo search, ready to type
- **AND** opening the filters with their button instead leaves the focus on the dialog

#### Scenario: Export from a project and the library
- **WHEN** photos are selected and a user presses `E`
- **THEN** the export dialog opens for these photos, in a project as well as in the library

### Requirement: Focus after removing filters
The projects list, archive, library and project photo list SHALL keep focus on a visible control when a user removes one or all active filters.

#### Scenario: Remove one of several filters
- **WHEN** the user removes a filter from the row of active filters
- **THEN** the next filter receives focus, or the previous one if the removed filter was at the end

#### Scenario: Clear the last filter
- **WHEN** the user removes the last filter, clears them all or chooses "Clear filters" after a search with no matches
- **THEN** focus returns to the button that opens the filters and stays there when results appear
- **AND** the on-screen keyboard stays closed

#### Scenario: Keep typing while filters change
- **WHEN** a search term appears, changes or disappears in the filter row while the user types
- **THEN** focus stays in the search field

### Requirement: Ratings with keys
In a project, `1` to `5`, `6` to `9`, `P` and `X` SHALL give all selected photos the same rating, label, pick or rejection. If all of them have it already, the key SHALL take it away. `0` SHALL remove the stars, and `U` a pick or rejection. The keys SHALL apply to the photo that was asked for last, also if the screen does not show it yet. While a dialog or a menu is open, they SHALL do nothing.

#### Scenario: Removing stars
- **WHEN** two selected photos have three stars and a user presses `3`
- **THEN** both have no stars

#### Scenario: Fast fingers
- **WHEN** a user presses the right arrow key and `P` right after it
- **THEN** the next photo is picked, and not the one before

### Requirement: Arrow keys in the library
In the grid and the list of the library, the arrow keys SHALL move the focus from photo to photo, and Home and End to the first and last one. The grid SHALL scroll to the photo. The Tab key SHALL stop at one photo only. Enter SHALL open the photo, Space SHALL select it, and Shift with a moving key SHALL select all photos on the way. `Ctrl`+`A` SHALL select all photos, and say why if that is not possible yet, because some are still loading.

#### Scenario: Down and select
- **WHEN** the grid has six columns, the second photo has the focus, and a user presses Shift with the down arrow key
- **THEN** the second to the eighth photo are selected, and the eighth has the focus

#### Scenario: Still loading
- **WHEN** 2,000 of 9,000 photos are loaded and a user presses `Ctrl`+`A`
- **THEN** the library says that the rest is still loading, and selects neither photos nor the text of the page

### Requirement: Sliders do not keep the keyboard
After a slider was moved with mouse or finger, the keys SHALL belong to the photos again. A slider reached with the Tab key SHALL keep the arrow keys. The tabs of a panel SHALL keep the arrow keys, Home and End while one of them has the focus, and SHALL NOT open another photo with them.

#### Scenario: Next photo after an edit
- **WHEN** a user moves the exposure with the mouse and then presses the right arrow key
- **THEN** the next photo opens and the exposure does not change

#### Scenario: Arrow keys after a click on a tab
- **WHEN** a user clicks "Edit" beside an open photo and then presses the right arrow key
- **THEN** the next photo opens, and "Edit" stays chosen

#### Scenario: Focused project divider
- **WHEN** a user focuses either side panel divider in a project and presses Left or Right
- **THEN** the divider moves in that direction within its limits, keeping focus, the current photo and the selection even with Shift held
- **AND** Enter or Space collapses the panel or restores its chosen width
- **AND** while collapsed, the arrow towards the photo restores the panel and the other arrow leaves it collapsed

#### Scenario: Closed panels
- **WHEN** both panels of a project are closed and a user goes through the page with the Tab key
- **THEN** only controls that can be seen get the focus

### Requirement: Next photo after rating
If the user switched it on, giving one photo stars, a label, a pick or a rejection SHALL go on to the next photo. Taking a mark away SHALL NOT. The device SHALL remember the setting. Shift with `1` to `5` SHALL go on once, whatever the setting is.

#### Scenario: Rejecting with the setting
- **WHEN** rejected photos are hidden and a user presses `X` on the third of ten photos
- **THEN** the photo that was the fourth is shown, and none is skipped

### Requirement: One history
Undo SHALL take back edits, stars, labels, picks, rejections and stacks of a project in the reverse order, and SHALL say what it took back. Photos that a filter had hidden SHALL be shown again. Rejecting SHALL offer undo in a message, also on phones. While a dialog or a menu is open, the keys for it SHALL do nothing.

#### Scenario: Rejected by mistake
- **WHEN** a user presses `X` instead of `C` and then Ctrl + Z
- **THEN** the photo is open again, is not rejected, and has the pick that it had before

### Requirement: Moving through the grid
In the grid of a project, the arrow keys SHALL move in all four directions, and Home and End to the first and last photo. The grid SHALL scroll to the photo, and it SHALL have a visible focus. With Shift, all photos on the way SHALL be selected. Enter SHALL open the photo.

#### Scenario: One row down
- **WHEN** the grid has six columns, the second photo is selected, and a user presses the down arrow key
- **THEN** the eighth photo is selected and completely visible

### Requirement: Visible keyboard selection in a project
In the compact project grid, selecting with the keyboard SHALL enter select mode. The marked tiles, their pressed states, the announced count and the actions SHALL refer to the same selection across changes of layout. Without a visible selection, keys for rating, picking, rejecting, labelling and removing photos SHALL leave the grid unchanged. An open photo SHALL still accept these keys.

#### Scenario: Select all on a narrow desktop
- **WHEN** a user presses `Ctrl`+`A` in the compact grid after the project has loaded
- **THEN** all photos shown by the filters are marked, the count is announced and the selection actions appear
- **AND** `Delete` removes just these photos from the project

#### Scenario: Resize during a selection
- **WHEN** a user selects a range with Shift and an arrow key, narrows the window and widens it again
- **THEN** the same photos stay selected and the count follows the layout

#### Scenario: No selection
- **WHEN** a user presses `X`, a star key or `Delete` before selecting in the compact grid, after Done or Escape, or after the last selected photo was hidden
- **THEN** no photo changes, including the photo where navigation would resume

#### Scenario: Open a photo from a selection
- **WHEN** a user opens one photo with Enter or `D` from a selection in the compact grid and presses `4`
- **THEN** only the open photo gets four stars

### Requirement: Leave a selection in a desktop grid
Escape SHALL close a menu or dialog first, leaving the selection alone. In a desktop project grid with several photos selected, Escape SHALL keep just the current photo selected, or the first selected photo in grid order if the current one was deselected. The grid SHALL show and focus that photo and start the next range there. In the library and trash, Escape SHALL clear the selection and leave selection mode.

#### Scenario: Shorten a selection to one photo
- **WHEN** a user selects the second through fourth photos of a project with Shift and presses Escape
- **THEN** only the fourth photo is selected and focused, and Shift with the left arrow selects the third and fourth photos

#### Scenario: Cancel a confirmation in the trash
- **WHEN** a user presses Escape while asked to delete two photos for good
- **THEN** both stay selected and a second Escape leaves selection mode

### Requirement: Delete in a desktop grid
Delete SHALL act only on the selection. In a project it SHALL remove the photos from that project only. In the library it SHALL move them to the trash. Both actions SHALL offer Undo. In the trash it SHALL ask before deleting the photos for good.

#### Scenario: Remove after leaving a multiple selection
- **WHEN** a user presses Escape and then Delete with several photos selected in a desktop project grid
- **THEN** only the remaining selected photo leaves the project and it stays in the library
