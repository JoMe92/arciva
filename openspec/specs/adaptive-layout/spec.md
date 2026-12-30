# adaptive-layout Specification

## Purpose
Define when Arciva uses its compact or desktop layout and make sure every action stays reachable on phones, tablets and desktops.

## Requirements

### Requirement: Single layout decision
The application SHALL use the compact layout when the viewport is narrower than 64rem (1024 px at the usual browser font size) or lower than 500 px, and the desktop layout otherwise, on every page. The layout and the space needed for button names SHALL follow changes to the browser font size while the page is open. Within that layout, grids and bars SHALL fit their columns, controls and labels to the space left by panels and chat.

#### Scenario: Change the browser font without reloading
- **WHEN** a user doubles the browser font from 16 to 32 px with Projects or Library open at 1440×900
- **THEN** the navigation moves to the bottom without waiting for a window resize
- **AND** after resizing to 360×640 and back to 1440×900 the navigation stays at the bottom and every header action stays inside the page
- **AND** restoring the usual font brings the navigation back to the header

#### Scenario: Wide, short screen
- **WHEN** a visitor opens a shared photo at 1100×430
- **THEN** the compact controls and the sheet for comments appear below the photo

#### Scenario: Photo position on a short screen
- **WHEN** a project photo is open at 1100×430
- **THEN** its position appears once in the header and the rating bar stays available below the photo

#### Scenario: Gallery beside the chat
- **WHEN** the owner gives the chat half of a 1024 px desktop
- **THEN** the visitors, photos and feedback share one column and the desktop navigation stays in the header

#### Scenario: Project grid beside the chat
- **WHEN** a desktop project grid has 1280 px of header space at the usual text size, with or without the chat
- **THEN** the thumbnail size slider is available, and it disappears when the header gets narrower

#### Scenario: Phone in landscape
- **WHEN** the workspace is opened at 844x390
- **THEN** the compact layout is shown and the photo area takes at least half of the viewport width

#### Scenario: Rotation
- **WHEN** a phone is rotated while a photo is open
- **THEN** the same photo and panel stay open in the new orientation

### Requirement: Revealing work with reduced motion
When bringing a control, opened group or selected thumbnail into view, Arciva SHALL respect the current reduced motion preference. With reduced motion enabled the reveal SHALL scroll without animation, preserving the intended focus and selection.

#### Scenario: Preference changes in an open project
- **WHEN** a user enables reduced motion without reloading and opens a group or selects a photo outside the visible film strip
- **THEN** the newly opened group or selected thumbnail comes into view without smooth scrolling
- **AND** the same control remains focused or the same photo selected as with motion enabled

### Requirement: Page frame and title
On the projects page, in the archive, in “Where else?” and when importing photos shared from another app, only the content SHALL scroll. Each page SHALL have one level-one heading, in the header on compact screens and at the start of the content on wide screens, including while loading and when empty.

#### Scenario: Page title on a phone
- **WHEN** a user opens “Collagen, Bücher, Filme”, “Handyfotos aussortieren” or “Auf Arciva umsteigen” in German at 360 or 390 px with the usual text size
- **THEN** the complete title fits on one or two lines in the same row as the back button and actions
- **AND** “Collages, books and films” also fits in English with room for New, Assistant and the menu
- **AND** a short title uses one line and a longer gallery name can end in an ellipsis on the second line while the heading retains the full name
- **AND** at 200 % text the English and German titles of the draft list both fit in the same header, with up to three lines when the viewport is at most 15 rem wide

#### Scenario: Many projects
- **WHEN** a user scrolls to the last project on the start page or in the archive
- **THEN** the header and navigation stay in view and the last tile can be seen in full

#### Scenario: Compare photos
- **WHEN** a user opens “Where else?” on a wide screen
- **THEN** the page title appears with the photo being compared, above the groups of matches

#### Scenario: Photos from another app
- **WHEN** a user shares two photos with Arciva on a phone
- **THEN** the header says “Import” and the content shows the number of photos above the choice of destination

### Requirement: No overlapping or clipped controls
Interactive controls MUST NOT overlap each other or extend beyond the viewport at any width from 360 px, except inside horizontally scrollable strips.

#### Scenario: Pages of the library
- **WHEN** the pages of the library do not fit beside each other
- **THEN** their row fades out at the side where it goes on, and shows the page that is open

#### Scenario: Workspace header
- **WHEN** the workspace is opened at 360, 820, 1024, 1280 or 1440 px width
- **THEN** every header control is fully visible and can be clicked

#### Scenario: Project name with all header actions
- **WHEN** a user opens “Studio Sommer 2025” in German with the assistant available at 360, 1280 or 1440 px and the usual font size
- **THEN** the project grid shows the entire name, using up to two lines on the phone
- **AND** longer names end in an ellipsis when needed, with the full name in the rename field

#### Scenario: German projects header with the assistant available
- **WHEN** a user opens Projects in German at 1024×768 with the usual font size and the option to set up the assistant
- **THEN** the names of the main places, the assistant and settings stay visible and the entire menu button fits in the same row

#### Scenario: Large letters on a phone
- **WHEN** a user has set the letters of the browser to 200 % and opens the page of projects at 360 px
- **THEN** the search has a row of its own above the filters, the projects stand in one column with their names, the words of the navigation are larger as well, and the buttons of a dialog stay inside of the screen

#### Scenario: Draft names with large text
- **WHEN** a user opens Collages, books and films at 360 or 390 px and doubles the browser text size
- **THEN** the two columns become one, with a larger preview and up to two lines for each draft name
- **AND** the details and menu stay separate, and the link and menu retain the full name

### Requirement: Stable header actions
The actions in page, photo and dialog headers SHALL keep their positions while the AI status loads, when it arrives and if the request fails. The header SHALL offer only actions available to the current account. Space reserved for an unavailable action SHALL accept neither focus nor input.

#### Scenario: Slow AI status on a phone
- **WHEN** the assistant becomes available while a user is about to press Add on Projects or Filters in a project
- **THEN** the same action stays under the user's finger, even if progress of the analysis appears too

#### Scenario: Switch accounts
- **WHEN** another account logs in after the assistant has finished a request
- **THEN** the header shows no assistant action until the new account's status is known and carries over no news of the previous chat

### Requirement: Audit of the layout
The automated layout audit SHALL include widths of 360, 390, 844 (390 high), 1024 and 1440 px. It SHALL verify the result of each action before recording the view and report a failed run if the expected state does not appear.

#### Scenario: Slow library or project
- **WHEN** the library or project grid shows only placeholders
- **THEN** the audit waits for a visible photo and reports a failure if the wait expires

#### Scenario: Filters and editing on a phone
- **WHEN** the audit opens the project filters and later chooses Color in Edit
- **THEN** it checks that the filters opened and that both the Color tab and the Color tool are active in their respective views

#### Scenario: Small touch targets
- **WHEN** a touch target is 44 px wide and 43 px high or 40 px wide and 44 px high
- **THEN** the audit reports it as small and accepts a target of 44 by 44 px

### Requirement: Words on buttons
On wide screens, the buttons in the header of a page and above an open photo of the library SHALL have a visible word, except for what everybody knows: back, menu, turn and zoom. If the room is not enough for that and the title, they SHALL show their icon alone, with the same name for screen readers and as a tooltip. On a phone, the actions of an open photo in the library and the trash SHALL be at the bottom, each with a word, and moving it to the trash or deleting it SHALL be last and set apart.

In a project, the buttons above the tools SHALL show "Copy" and "Paste" and the rating controls SHALL show "Pick" and "Reject" wherever the pair of words fits in its row. Each comparison column SHALL use its own width. If a pair cannot fit, the buttons SHALL keep distinct icons, accessible names and titles without taking space from the stars or adding a row. The photo menu SHALL show both rating words.

#### Scenario: Resize the editing panel
- **WHEN** a user widens the panel from 320 to 560 px at the default text size
- **THEN** the two sheets and clipboard give way to labelled buttons in the same row, still named "Copy edits" and "Paste edits" for screen readers

#### Scenario: Rate photos in a narrow space
- **WHEN** the words would displace the stars below a photo or in a narrow comparison column
- **THEN** the tick still means "Pick" and the cross "Reject", each with its pressed state and name, and the words return together when there is room

#### Scenario: Settings on a desktop
- **WHEN** a user opens the library or the projects in the desktop layout with the chat closed
- **THEN** the button for the settings says "Settings", and logging out is an entry with a word in the menu

#### Scenario: Settings inside a project
- **WHEN** the header of a project has 1180 px or more at the usual text size
- **THEN** the settings are a button in it, and below that an entry of its menu

#### Scenario: A project beside the chat
- **WHEN** the header of a project has less than 1180 px at the usual text size
- **THEN** its buttons show their icons, and the name of the project stays readable

#### Scenario: Assistant in different headers
- **WHEN** the chat leaves 1280 px for the page at the usual text size
- **THEN** a page header shows the word "Assistant" and the project header keeps the icon with the same accessible name to leave room for the project name and tools

### Requirement: Library on compact screens
The library SHALL show photos in the full width of a compact screen.

#### Scenario: Browse on a phone
- **WHEN** a user opens the library at 390 px width
- **THEN** photos use the full content width in at least three columns

#### Scenario: Choose a project or date on a phone
- **WHEN** a user switches the source to projects or dates at 390 px width
- **THEN** the source is chosen from a collapsible control

### Requirement: Project cards show photos
The project list SHALL provide preview images from the project's photos when none were selected as preview.

#### Scenario: Unrated project
- **WHEN** a project has processed photos but no chosen preview
- **THEN** its card shows one of those photos

### Requirement: Main navigation
Projects, library, archive and color profiles SHALL be reachable from each other with one tap and SHALL mark the current page. Compact screens show this navigation at the bottom, or at the side if they are lower than 500 px. Wide screens show it in the header.

A page below one of these places SHALL mark its place. "This phone" belongs to the library. The devices and the switch from another app belong to the settings, whose button is marked on wide screens. The library SHALL only have pages that show photos: all photos, the map, people and things, similar photos, shared galleries and the trash.

#### Scenario: From the library to the archive on a phone
- **WHEN** a user taps Archive in the library
- **THEN** the archive opens and is marked as the current page

#### Scenario: Phone in landscape
- **WHEN** the library is opened at 844×390
- **THEN** the navigation is at the left edge and photos use at least 60 % of the height
- **AND** at the default text size the German label "Farbprofile" fits on one line

#### Scenario: Page of the library
- **WHEN** a user opens the map, the shared galleries or another page of the library
- **THEN** a second row on a wide screen leads to all of them, and on a phone the header leads back to the library

#### Scenario: Page below the projects
- **WHEN** a user opens the list of all collages, books and films
- **THEN** "Projects" is marked, a second row on a wide screen leads back to all projects, and on a phone the header does

#### Scenario: Color profiles on a phone
- **WHEN** a user opens the color profiles at 360 px width
- **THEN** all four places are in the bar at the bottom with their words, and "Color profiles" is marked

### Requirement: Names in compact navigation
Each name SHALL fit inside its own link as the browser text grows. The bar SHALL allow larger text when there are only three places.

#### Scenario: Large German names in the navigation
- **WHEN** a user opens Projects in German at 360 px with browser text at 200 %
- **THEN** “Mediathek” and “Farbprofile” are fully visible below their icons and stay inside their respective links

#### Scenario: Phone without a server
- **WHEN** a user opens Projects at 360 px with text at 200 % on a phone used without a server
- **THEN** the names of Projects, Library and Archive can grow into the room left by Color profiles

### Requirement: Page headings
On compact and wide screens, the page for an unknown address and the page that receives shared photos SHALL each have exactly one `h1` naming the page in the language of the interface. A heading for the current state SHALL follow it as an `h2`.

#### Scenario: Unknown address
- **WHEN** a user opens an address that does not exist
- **THEN** “Page not found” is the page heading and “This page does not exist” is the subheading
- **AND** the page leads to the projects and the library

#### Scenario: Photos from another app
- **WHEN** Arciva looks for shared photos, finds none, imports photos or reports a failure
- **THEN** “Import” stays the page heading and any message heading or photo count appears below it

### Requirement: Project tiles
The start page and the archive SHALL show projects as tiles of equal cover height, with the number of photos and always in the same order and size, and with at least two tiles per row. A tap anywhere on a tile except its menu SHALL open the project.

#### Scenario: Start page on a phone
- **WHEN** a user with six projects opens the start page at 390×844
- **THEN** at least four projects are visible without scrolling

#### Scenario: Start page on a desktop
- **WHEN** a user with twelve projects opens the start page at 1440×900
- **THEN** at least ten projects are visible without scrolling

#### Scenario: Come back
- **WHEN** a user opens the start page again
- **THEN** every project is where it was before

#### Scenario: Project without photos
- **WHEN** a project has no photos
- **THEN** its tile is as high as the others and shows "0 photos"

### Requirement: Controls leave room for content
On screens lower than 500 px, controls above the content SHALL take one row, and the login form SHALL be fully visible. On higher phones, the controls of the library SHALL take at most two rows while nothing is searched or filtered.

#### Scenario: Library in landscape
- **WHEN** the library is opened at 844×390
- **THEN** source, search and filters are in one row

#### Scenario: Login in landscape
- **WHEN** the server confirms that an account exists and the login page is open at 844×390
- **THEN** the email and password fields and "Log in" are visible without scrolling
- **AND** only a server without an account offers to create the first one

#### Scenario: Library on a small phone
- **WHEN** the library is opened at 360×640
- **THEN** the photos start within the upper 30 % of the screen

#### Scenario: Select on a small phone
- **WHEN** a user taps "Select" in the library at 360×640
- **THEN** the photos stay where they are, and the number of selected photos, "Select all" and "Done" are in the first row

### Requirement: Room for the photo on wide screens
On wide screens, an open project without the assistant SHALL give the photo at least half of the width at 1440 px with both side panels open by default. The side panels SHALL fill their columns without gaps around them. A width that the user has chosen SHALL be kept.

Beside the assistant, the project SHALL reserve at least half of the width left after the chat and the two resize handles, and at least 360 px, for the grid or the open photo. A user MAY explicitly open one panel even when this leaves less room. Automatic changes SHALL preserve the chosen panel widths and thumbnail size.

#### Scenario: Both panels open
- **WHEN** a project is opened at 1440×900 for the first time
- **THEN** the area of the photo is at least 720 px wide

#### Scenario: Collapse the project panel
- **WHEN** a user collapses the left panel of a project
- **THEN** the rail starts with "Date" and "Overview", followed by "Collages, books and films" when present and then "Import"

#### Scenario: Chosen width
- **WHEN** a user has made a panel wider and opens the project again
- **THEN** the panel has the chosen width

#### Scenario: Browse beside the assistant
- **WHEN** the assistant is 380 px wide or takes half the screen and the project uses the default thumbnail size
- **THEN** at least three photos fit side by side at 1440 px and at least two at 1024 px

#### Scenario: Close the assistant
- **WHEN** a user closes the assistant after the project has narrowed or collapsed panels to make room
- **THEN** the panels return to their previous widths and open or closed states

### Requirement: Zoom on the photo
On wide screens, the controls to zoom in, zoom out and fit the photo SHALL be on the photo. While zoomed in, an overview SHALL show the photo with its adjustments and mark the visible part. The overview SHALL move the visible part when it is clicked or dragged. The controls SHALL say how large the pixels of the photo are, where 100 % means that each one is a pixel of the screen. A double click, `Z` and the button in the middle SHALL change between the whole photo and 100 %, and `+` and `-` SHALL zoom.

The zoom buttons and the corresponding `+` and `-` keys SHALL multiply and divide the current magnification by 1.2, within the zoom limits, wherever a photo is open. On desktop the controls SHALL sit at the bottom right of the photo area. A comparison SHALL have one set of controls for all photos, above the ratings of the last photo.

#### Scenario: Same step in a project and the library
- **WHEN** a user clicks `+` once on a photo that fits the view, then presses `-`
- **THEN** the photo grows to 1.2 times its fitted size and then fits the view again

#### Scenario: Shared zoom in a comparison
- **WHEN** a user compares two to four photos on desktop and clicks `+` at the bottom right
- **THEN** all photos zoom in by one step and the ratings of each photo stay reachable

#### Scenario: Check the sharpness
- **WHEN** a user clicks an eye in the photo twice
- **THEN** the photo is shown at 100 % with the eye at the mouse, and another double click shows all of it

#### Scenario: Every pixel at 100 %
- **WHEN** a photo is shown at 100 %, on a screen with 1, 1.5 or 2 pixels per point
- **THEN** each pixel of the photo is exactly one pixel of the screen, as in an export in full size, and none is mixed with the one beside it

#### Scenario: Zoom in
- **WHEN** a user zooms into a photo with the controls
- **THEN** the overview appears and marks the visible part

#### Scenario: Fit
- **WHEN** a user chooses to fit the photo
- **THEN** the whole photo is visible and the overview disappears

#### Scenario: Move the visible part
- **WHEN** a user clicks a corner of the overview
- **THEN** the photo shows that corner

#### Scenario: Inspect a corner without dragging
- **WHEN** a user opens the move control on a magnified project photo, library photo or comparison
- **THEN** the direction buttons and arrow keys move the view by half its visible area up to the edge, with the same zoom, selection and active photo
- **AND** Escape closes the control and returns focus to its button before a further Escape can leave the viewer

### Requirement: Cull with the mouse
On wide screens, stars, pick, reject and colour label SHALL be available below the photo and below the grid. They SHALL apply to the selected photos, and be disabled while no photo is selected. The tiles of the grid SHALL show these values, and nothing for photos without them.

#### Scenario: Resize a project grid with both panels open
- **WHEN** the user narrows a desktop window from 1440 to 1024 px and widens it again
- **THEN** Pick and Reject each keep a target of at least 44 by 44 px, even where only their icons fit

#### Scenario: Rate a photo in the detail view
- **WHEN** a user clicks the fourth star below a photo
- **THEN** the photo has four stars

#### Scenario: Reject several photos in the grid
- **WHEN** a user selects three photos in the grid and clicks reject
- **THEN** all three are rejected

### Requirement: Menus with usable entries
The menu of a project SHALL only have entries that can be used at the moment, in groups that are set apart. On wide screens, what changes the photos SHALL be in a menu beside the number of selected photos, and what makes something out of them in the menu "Share". While photos are selected on a phone, both SHALL be in the bar at the bottom instead of the menu of the project. Every menu SHALL be usable with the arrow keys and close with Escape.

#### Scenario: Nothing selected
- **WHEN** a user opens the menu in the list of photos on a phone and no photo is selected
- **THEN** it has no entries for photos, such as turning or moving to the trash

#### Scenario: Photo open
- **WHEN** a user opens the menu while a photo is open
- **THEN** the entries for this photo are there, and on a phone none for the whole application except the settings

#### Scenario: Commands for an open project photo on a phone
- **WHEN** a user opens "More actions" for a project photo on a phone
- **THEN** one sheet SHALL show the available commands in peer tabs for "Actions" (edits, turning and removal), "Photo info" (changes to the data), "Share" (output and slideshow) and "Project" (organizing photos, device copies and settings)
- **AND** empty tabs SHALL be omitted, only one list SHALL be visible at a time and no entry SHALL open another menu
- **AND** the tabs SHALL stay visible when the list scrolls, the arrow keys SHALL work in both the tabs and the list, and Escape SHALL return focus to "More actions" with the same photo open

#### Scenario: Automatic corrections
- **WHEN** a user chooses "Auto" in the header on a wide screen
- **THEN** exposure, white balance and horizon can be corrected one by one or together

### Requirement: Menu entries that open a dialog
In a menu, including a context menu and a menu shown as a sheet on a phone, an action that asks for input in a dialog or form SHALL end with "…" in both the visible label and the accessible name. Direct buttons in an action bar MAY keep their short labels without the ellipsis.

#### Scenario: Actions for a photo in the library
- **WHEN** a user opens the context menu of a photo in the library
- **THEN** the entries read "Add to project…", "Export…" and "Share gallery…", while "Turn right" has no ellipsis

#### Scenario: More on a phone
- **WHEN** a user selects a photo in the library on a phone and opens "More"
- **THEN** the menu offers "Share gallery…" and the direct buttons keep "Add" and "Export"

#### Scenario: Library actions in a menu
- **WHEN** the context menu of a photo or the menu for selected photos offers sharing a gallery and turning
- **THEN** "Share gallery" comes before the turns, directly after "Export" if it is in the same menu

### Requirement: Entries say how many photos they take
Printing, sharing a gallery, the slideshow, and adding to another or a new project SHALL name the number of photos they take. Printing and adding to a project take the selected photos. A gallery and a slideshow take the selected ones if there are several, and otherwise all that are shown, as one photo is always selected on a wide screen. While not all photos are loaded, the number SHALL be left out.

#### Scenario: One photo selected
- **WHEN** one of 23 shown photos is selected and the user opens "Share"
- **THEN** it offers "Print 1 photo…" and "Share gallery of 23 photos…"

### Requirement: Same names on every device
Changing a photo SHALL be called "Edit" and its data "Info" on every device.

#### Scenario: Computer
- **WHEN** a photo is open on a wide screen
- **THEN** the tabs beside it are "Info" and "Edit"

#### Scenario: Phone
- **WHEN** the project navigation is at the bottom or at the side of a phone
- **THEN** "Info" and "Edit" follow "Photos" in the same order as the tabs on a computer

### Requirement: Empty pages lead on
A page without content SHALL say what it is for and offer the first step, if there is one. It SHALL NOT offer to search or filter.

#### Scenario: New account
- **WHEN** a user without projects opens the start page
- **THEN** it explains what a project is and offers to create one or to import photos

#### Scenario: Import without a project
- **WHEN** a user chooses "Import photos into the library" on the start page and selects files
- **THEN** the import starts and the library is shown

#### Scenario: Empty library
- **WHEN** a user without photos opens the library
- **THEN** the import is offered, and there are no search and filters

#### Scenario: Empty page without enough room
- **WHEN** a page without content is higher than the screen, such as the empty trash at 360 px with letters at 200 %
- **THEN** it begins at the top with its whole picture, and the rest can be scrolled to

#### Scenario: Last photos deleted
- **WHEN** a user moves all photos to the trash
- **THEN** the empty library is shown and the deletion can still be undone

### Requirement: Reachable results and retries
A list with no matches SHALL distinguish its current search from an empty collection. A retry in progress SHALL have a visible busy label and prevent duplicate requests until it completes.

#### Scenario: No matches with large text
- **WHEN** a search matches nothing at 360 × 640 with text at 200 %
- **THEN** the user can reach the individual filters, clear all criteria and scroll to the full result message and its clear action without anything hidden behind navigation

#### Scenario: A search completes with no matching photos
- **WHEN** the last project photos arrive without a match
- **THEN** the provisional message changes to the final result in the same status, keeping keyboard focus where the user left it

#### Scenario: Retry fails
- **WHEN** the user retries a failed load and the server still cannot supply the content
- **THEN** the busy label returns to "Try again" and another attempt is possible

### Requirement: Settings that wait for an answer
Each part of Settings SHALL say what it is loading until the first answer arrives. If a request fails, that part SHALL say what could not be loaded and offer to retry just that request. Other settings SHALL stay usable.

#### Scenario: Settings open before the server answers
- **WHEN** the choice for RAW and JPEG or the size of the download of all originals is still unknown
- **THEN** the section shows what is loading in place of the switch or download
- **AND** only an answer with zero photos says that there are no photos

#### Scenario: Accounts and devices without a connection
- **WHEN** the list of accounts, the phones and browsers or the summary of computers that help is waiting for the network
- **THEN** the missing part says "No connection" and loads by itself when the connection is back
- **AND** information already shown stays in sight

### Requirement: Pages without a connection
A page whose content waits for the network SHALL say that there is no connection, that nothing is lost, and that it loads by itself. It MUST NOT say that there is nothing, nor show a number of photos it does not know. Content that is already loaded SHALL stay.

#### Scenario: Open a page for the first time without a connection
- **WHEN** a user opens the library, the trash, the similar photos or the projects, and the browser has no connection
- **THEN** the page says "No connection" instead of that it is empty

#### Scenario: The connection is back
- **WHEN** the browser has a connection again
- **THEN** the page loads without a reload

#### Scenario: Open Arciva without a connection
- **WHEN** Arciva is opened or loaded again, and the server cannot be reached or answers with an error of its own
- **THEN** it says "No connection", or that the server has a problem, and shows neither the login nor anything of an account
- **AND** it asks again by itself, and goes on with the account that the server names
- **AND** the login only appears when the server says that nobody is logged in

#### Scenario: Come back to a project without a connection
- **WHEN** a user leaves a project, and comes back to it while the server cannot be reached
- **THEN** its photos and edits are shown as they were left, with a notice that new ones are missing
- **AND** the current list is loaded by itself when the server can be reached
- **AND** nothing of it is kept after a logout

#### Scenario: Go to a page whose code is not here yet
- **WHEN** a user without a connection goes to a page or opens a dialog that this window has not loaded yet
- **THEN** the application stays, says "No connection" in its place, and keeps the way to the other pages
- **AND** the page or dialog follows by itself when the server can be reached
