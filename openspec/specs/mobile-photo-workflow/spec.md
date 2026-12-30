# mobile-photo-workflow Specification

## Purpose
Define how photos are browsed, opened, rated, selected and edited by touch.

## Requirements

### Requirement: Tap to open
In the compact grid a single tap on a photo SHALL open it in the detail view.

#### Scenario: Open a photo
- **WHEN** a user taps a photo outside select mode
- **THEN** that photo is shown in the detail view

### Requirement: Select mode
The compact grid SHALL offer a select mode for choosing several photos and exporting them.

#### Scenario: Select several photos
- **WHEN** a user activates select mode and taps three photos
- **THEN** three photos are selected, the count is shown, and export applies to those three

#### Scenario: Change the selection without moving the next target
- **WHEN** selection mode is active and the number of selected photos goes from one to two, to five and back
- **THEN** Compare stays in its place and is enabled only for two to four comparable photos
- **AND** the first visible row and Done keep their positions throughout the change

#### Scenario: Edit after removing a mark
- **WHEN** a user removes a mark in the project grid and chooses Edit while other photos remain marked
- **THEN** Edit opens a photo that is still marked, even when only one remains

### Requirement: Gesture navigation
The compact detail view and the viewer of the library SHALL support swiping between photos, pinch to zoom, and double tap to toggle zoom. During a swipe the photo SHALL follow the finger, with the neighbouring photo beside it. Zooming SHALL keep the place below the fingers or the pointer where it is, and reach at least the real pixels of the photo.

On compact screens, the open photo in a project or the library and the comparison of photos SHALL also offer visible, named buttons to zoom in, zoom out and fit the photo. The comparison SHALL have one set of buttons for all photos.

#### Scenario: Swipe
- **WHEN** a user swipes left on an unzoomed photo
- **THEN** the next photo is shown

#### Scenario: Zoomed photo
- **WHEN** a photo is zoomed in and the user drags
- **THEN** the photo is panned and the current photo does not change

#### Scenario: Zoom to a face
- **WHEN** a user double taps a face near the edge of the photo
- **THEN** the magnified photo shows the face

#### Scenario: Two fingers
- **WHEN** a user moves both fingers during a pinch
- **THEN** the photo follows them

#### Scenario: Zoom without a gesture
- **WHEN** a user opens a photo in a project or the library on a compact screen
- **THEN** visible, named buttons let them zoom in, zoom out and fit the magnified photo without a gesture or keyboard
- **AND** these buttons keep their size while the photo is magnified

#### Scenario: Swipe that is too short
- **WHEN** a user moves the photo slowly by a tenth of the screen and lifts the finger
- **THEN** the photo slides back

#### Scenario: Fast swipes
- **WHEN** a user swipes again while the photo is still sliding into place
- **THEN** the second swipe counts as well

#### Scenario: Last photo
- **WHEN** a user swipes to the left on the last photo
- **THEN** the photo gives way a little, slides back and stays

### Requirement: Touch culling
The compact detail view SHALL offer rating, pick, reject and color label below the photo. Each star and each other control SHALL have its own touch target at least 44 px wide and high, also when the AI suggests a rating.

#### Scenario: Rating with a suggestion on a phone
- **WHEN** a user opens a photo with a suggested rating at 360 px width
- **THEN** the suggestion is above the row of five stars, pick, reject and color label
- **AND** accepting the suggestion leaves the row in place

#### Scenario: Rate by touch
- **WHEN** a user taps the fourth star
- **THEN** the current photo is rated four stars

### Requirement: Mobile editing
Quick Fix SHALL be reachable from the compact navigation with the edited photo visible at the same time as the controls.

#### Scenario: Adjust exposure on a phone
- **WHEN** a user opens Edit at 390x844 and moves a slider
- **THEN** the photo above the controls shows the adjustment

#### Scenario: Leave Edit with a tool on the photo
- **WHEN** a brush or another tool on the photo is on and the user leaves Edit with the arrow, the navigation or the back of the browser
- **THEN** the tool ends, what was drawn stays saved, and the photos are shown as without the tool

#### Scenario: Back of the phone with a tool on the photo
- **WHEN** a tool on the photo is on and the user presses the back of an Android phone
- **THEN** only the tool ends, and the next press leaves Edit

### Requirement: Slider values on touch screens
The value of a slider, the field that replaces it and the reset beside it SHALL each have a touch target at least 44 px wide and 44 px high. Their targets MUST NOT overlap each other or the track.

#### Scenario: Enter a single-digit value
- **WHEN** a user taps the lower edge of the number for contrast in Exposure or the border of a social media image at 390×844
- **THEN** the number becomes a field and the slider stays at its current value

#### Scenario: Reset a changed value
- **WHEN** the reset appears beside the number
- **THEN** the user can tap either target independently and the row keeps its height

### Requirement: Adjustment tools without searching
On a phone the parts of the tools and the tools of the chosen part SHALL be in two bars that stay visible in the Edit tab. All parts SHALL be visible without swiping at 390 px width, so that every tool is at most two taps away. A part SHALL open with the tool that was used last in it. Only the controls of the chosen tool SHALL be shown.

Each part and each tool in these bars SHALL have its own touch target at least 44 CSS pixels wide and high. Adjacent targets MUST NOT overlap.

#### Scenario: Choose a tool with a short name
- **WHEN** a user taps the Color tab and then HSL at 360×640
- **THEN** Color stays selected and HSL is pressed, with its controls below the two bars

#### Scenario: Open the Edit tab
- **WHEN** a user opens the Edit tab on a 360×640 phone
- **THEN** the photo, both bars and the first slider are visible without scrolling

#### Scenario: Edit without opening the photo first
- **WHEN** the user taps Edit in the grid and starts to crop
- **THEN** the crop starts at once, and back cancels it

#### Scenario: Change the tool
- **WHEN** a user taps another tool
- **THEN** its controls replace the previous ones at the same place

#### Scenario: Find changes
- **WHEN** a tool changes the photo
- **THEN** its entry in the bar and its part are marked

### Requirement: Export without a selection
On compact screens, Export SHALL apply to all photos shown when none is selected, and the dialog SHALL name their number.

#### Scenario: Nothing selected
- **WHEN** a user taps Export in a project with 23 photos and no selection
- **THEN** the dialog opens with the title "Export all photos" and names 23 photos

#### Scenario: Filter active
- **WHEN** a filter shows 4 of 23 photos and none is selected
- **THEN** the export applies to those 4 photos

### Requirement: Reachable export choices
Every choice in the export dialog SHALL have a touch area at least 44 px high on touch screens.

#### Scenario: Radio button
- **WHEN** a user taps the text "Original size" on a phone
- **THEN** the choice is made, and its row is at least 44 px high

### Requirement: Project panel
The project panel SHALL start with the date filter, followed by the data of the project, and SHALL NOT contain functions that do not exist.

#### Scenario: Filter by day on a phone
- **WHEN** a user opens "Project" on a 360×640 phone and chooses a day
- **THEN** the filter was visible without scrolling, and the photos of that day are shown

#### Scenario: Add a tag on a phone
- **WHEN** a user adds a tag on a 360×640 phone
- **THEN** the field and its button are on the same line

### Requirement: Only visible photos are rendered
Grid and filmstrip SHALL create elements only for photos on the screen and close to it, while the scroll bar reflects all photos.

#### Scenario: Scroll through a large project
- **WHEN** a user scrolls to the end of a project with 5,000 photos
- **THEN** the last photo is shown and the page has elements for less than 200 photos

#### Scenario: Back from a photo
- **WHEN** a user opens a photo far down in the grid and goes back on a phone
- **THEN** the grid is at the same position

### Requirement: Incomplete photo lists are visible
If the photos of a project cannot be loaded completely, the workspace SHALL say so, offer to try again, and keep trying on its own.

#### Scenario: Connection lost while loading
- **WHEN** the newest photos of a project are shown and loading the older ones fails
- **THEN** a message says that older photos are missing, and it disappears once all photos are loaded

### Requirement: Actions for a selection
While photos are being selected on a compact screen, the main actions for them SHALL take the place of the navigation, with a text on each button and a touch area at least 44 px high.

#### Scenario: Project
- **WHEN** a user selects three photos of a project at 360×640
- **THEN** edit, turn, export and remove are at the bottom of the screen and apply to those three photos

#### Scenario: Low screen
- **WHEN** a user selects photos at 844×390
- **THEN** the same actions are at the left edge and all of them are visible

#### Scenario: Nothing selected yet
- **WHEN** the select mode starts
- **THEN** the actions are shown but cannot be used

#### Scenario: Done
- **WHEN** the user taps "Done"
- **THEN** the navigation is back

### Requirement: Cull a selection
On a compact screen a user SHALL be able to rate, pick, reject and label all selected photos at once.

#### Scenario: Rate three photos
- **WHEN** three photos are selected and the user taps the fourth star
- **THEN** all three are rated four stars

#### Scenario: Different states
- **WHEN** one of two selected photos is picked and the user taps "Pick"
- **THEN** both are picked

#### Scenario: Remove a rating
- **WHEN** the user taps the star that is the current rating
- **THEN** the photos have no rating

### Requirement: Compare photos
With two to four photos selected in a project, the system SHALL offer to show them together on the whole screen, with their adjustments. Zoom and position SHALL be the same for all of them. Each photo SHALL be shown as large as the format of the screen allows, and have its own controls to rate, pick, reject, and take it out of the comparison.

#### Scenario: Four photos on a phone
- **WHEN** a user compares four photos at 360 px width or on a phone on its side
- **THEN** each photo remains visible with five stars, pick and reject below it
- **AND** each of these controls has a separate touch target at least 44 px wide and high, on two rows when needed

#### Scenario: Which one is sharp
- **WHEN** a user compares two photos and double taps a face in one of them
- **THEN** both photos are magnified at the same place and show their real pixels

#### Scenario: Compare without a gesture
- **WHEN** a user compares photos on a compact screen
- **THEN** one visible group of buttons zooms in, zooms out and fits all the photos together

#### Scenario: Cropped photo
- **WHEN** a photo of a comparison or a slideshow was cropped to a square
- **THEN** it is shown as a square, and nothing in it is stretched

#### Scenario: Reject one of them
- **WHEN** a user rejects a photo in the comparison
- **THEN** only this photo is rejected and can still be told apart from the others

#### Scenario: Narrow it down
- **WHEN** a user takes a photo out of a comparison of three
- **THEN** the other two become larger, and nothing else changes about the photo

#### Scenario: Leave on a phone
- **WHEN** a user goes back with the gesture of the phone
- **THEN** the photos are shown as before, and the same ones are selected

### Requirement: Slideshow
The system SHALL show the photos of a project one after the other on the whole screen, with their adjustments: the selected ones if there are several, otherwise all that the filters let through, from the current one on. After the last photo it SHALL start again. The user SHALL be able to pause, to go to the photo before and after, and to choose the time for each photo, which the device remembers. During playback the controls SHALL hide after three seconds of inactivity unless a control has keyboard focus. Hidden controls SHALL be inert. The slideshow SHALL wait while a photo is magnified. Where the browser allows it, it SHALL use the full screen and keep the screen on.

#### Scenario: Show the selected photos
- **WHEN** a user selects three photos and starts the slideshow
- **THEN** only these three are shown, again and again

#### Scenario: Reach the slideshow controls with the keyboard
- **WHEN** the controls are hidden and the user presses Tab or Shift+Tab
- **THEN** the controls appear and the same keystroke focuses the first or last control respectively
- **AND** the controls stay visible while one has keyboard focus, even as the photos advance

#### Scenario: Look closer
- **WHEN** a user magnifies a photo during the slideshow
- **THEN** it stays until it is shown as a whole again

#### Scenario: Leave the full screen
- **WHEN** a user leaves the full screen with Escape, or goes back with the gesture of the phone
- **THEN** the slideshow ends and the project is shown as before

### Requirement: Photo on the whole screen
A single tap on an open photo SHALL hide the bars and tools, in projects and in the library, and the next one SHALL show them again. A visible button on both compact and wide screens and the key F SHALL do the same. Swiping, pinching, double tap and the keys for ratings SHALL keep working.

#### Scenario: Show the controls again without a gesture
- **WHEN** a user chooses "Only the photo" on a compact screen
- **THEN** the zoom buttons disappear and a named button stays in reach to show the controls again without changing the photo or its zoom

#### Scenario: Phone held sideways
- **WHEN** a user taps an open photo at 844×390
- **THEN** the photo uses the full height of the screen

#### Scenario: Next photo
- **WHEN** a user swipes while the controls are hidden
- **THEN** the next photo is shown, also without controls

#### Scenario: Double tap
- **WHEN** a user double taps the photo
- **THEN** it is magnified and the controls stay as they are

#### Scenario: Back to the grid
- **WHEN** a user goes back while the controls are hidden and opens another photo
- **THEN** the controls are shown

### Requirement: Position of the open photo
In the library and a project, the position of the open photo SHALL appear in the header on compact screens and below the photo on a desktop. When several photos are available, buttons for the previous and next photo SHALL follow the position without needing a hover, a gesture or the filmstrip. They SHALL stay outside the photo and disappear in photo-only mode and while a tool is active on the photo.

#### Scenario: Fourth photo
- **WHEN** a user opens the fourth of 23 photos
- **THEN** the header shows "4 of 23"

#### Scenario: Phone turned sideways
- **WHEN** a user turns the phone to 844×390 with the first photo open and taps "Next photo"
- **THEN** the second photo opens and the position in the header changes with it
- **AND** at either end of the list only the button leading past that end is disabled

#### Scenario: Tool on the photo
- **WHEN** a user starts a brush in Edit
- **THEN** the arrows disappear and the position stays visible
- **AND** the arrows return when the brush is put away

### Requirement: The photo stays visible
On compact screens, "Edit" and "Info" SHALL show the photo that they are about, in the same place, together with its position in the header.

#### Scenario: Data of the next photo
- **WHEN** a user swipes over the photo in "Info"
- **THEN** the next photo and its data are shown

#### Scenario: From Info to Edit
- **WHEN** a user changes from "Info" to "Edit"
- **THEN** the photo keeps its place and size

#### Scenario: Header
- **WHEN** "Edit" or "Info" is open for the fourth of 23 photos
- **THEN** the header shows "4 of 23" and no filters

### Requirement: Choose the library on Android

An Android installation with a configured server SHALL let the user open Phone or Cloud without disconnecting. It SHALL remember the choice across restarts.

#### Scenario: The server is unreachable

- **WHEN** a user chooses Phone in Projects, Library, This phone or while waiting for the server or login
- **THEN** the app opens the local gallery and editor without a server response
- **AND** it offers access to Android photos and local album selection independently of backup

#### Scenario: Keep work separate

- **WHEN** Phone and a cloud account both know the same original
- **THEN** each keeps its own association, projects, ratings and edits through refreshes and switches
- **AND** the app waits for pending local writes before leaving and offers a retry if persistence fails

#### Scenario: Return to Cloud

- **WHEN** the user returns to Cloud
- **THEN** the saved server and its usual session checks apply
- **AND** backup resumes under the existing rules without adopting local albums or edits
- **AND** a late answer from the previous page cannot change the active login

### Requirement: Recovery after Android denies photo access
The app SHALL explain how to check the permissions of the running edition in the selected language. A refusal when saving edits SHALL leave the edits on this phone and offer an actionable explanation.

#### Scenario: Two editions installed
- **WHEN** Android refuses photo access while the server edition and the local edition are both installed
- **THEN** the instructions lead to the app info of the edition in use, without assuming the two launchers have the same name

#### Scenario: Original unreadable during edits export
- **WHEN** a shared photo needs its original to identify it in the edits file and Android denies access
- **THEN** no successful save is recorded, the message explains how to check access, and the same edits can be saved after access is available
