# photo-library Specification

## Purpose
The library shows every photo of a user in one place, independent of projects, and leads from a photo to its projects.

## Requirements

### Requirement: All photos in one place
The library SHALL show every imported photo of the user, independent of projects, and SHALL open with all photos, newest first.

#### Scenario: Open the library
- **WHEN** a user with photos in two projects opens the library
- **THEN** the photos of both projects are shown and the count covers all of them

#### Scenario: Photo without a project
- **WHEN** a photo is imported directly into the library
- **THEN** it appears in the library

#### Scenario: Slow processing
- **WHEN** the server needs a long time to process an imported photo
- **THEN** the open library shows the photo as soon as it is ready

#### Scenario: Photo in several projects
- **WHEN** a photo belongs to two projects
- **THEN** it appears once

#### Scenario: Archived project
- **WHEN** a project is archived
- **THEN** its photos stay in the library

### Requirement: Ratings in the library grid
For a photo the user has rated, the grid SHALL show a star beside the rating even if the device font lacks the star. The accessible name of the photo button SHALL include the rating in the language of the interface.

#### Scenario: Select a rated photo
- **WHEN** a user selects a photo rated four stars on a phone whose font has no star
- **THEN** the tile shows a star and the number 4, and its name includes "4 stars" in English or "4 Sterne" in German

### Requirement: Stack RAW and JPEG everywhere
A user SHALL be able to choose once for their account whether the RAW and the JPEG file of a shot are shown as one photo. The choice SHALL count in the library and in all projects, and SHALL be offered in the settings and in the menu of a project. Without a choice, pairs SHALL be stacked if a project stacked them in an earlier version. In the library, files that no project pairs SHALL be a pair if only these two have the same name and the same capture time. Files from a folder for exports are left out. Files of other accounts MUST NOT be paired.

#### Scenario: Import into the library
- **WHEN** pairs are stacked and a user imports the RAW and JPEG files of 100 shots into the library
- **THEN** the library shows 100 photos, and actions apply to both files

#### Scenario: Turned on in a project
- **WHEN** a user turns stacking on in one project
- **THEN** the library and the other projects stack pairs as well

#### Scenario: Not stacked
- **WHEN** stacking is off
- **THEN** the library and the projects show both files

#### Scenario: Same name again
- **WHEN** a camera gave the same name to a RAW and a JPEG file of different shots
- **THEN** they are two photos in the library

### Requirement: Narrow down the library
The library SHALL offer projects, dates, a search and filters to narrow down the photos.

#### Scenario: Year
- **WHEN** a user chooses a year
- **THEN** all photos of that year are shown without choosing a month or day

#### Scenario: Type
- **WHEN** a user filters by RAW
- **THEN** only RAW photos are shown

#### Scenario: Search
- **WHEN** a user searches for a project name
- **THEN** the photos of that project are shown

### Requirement: Order
The library SHALL offer the same orders as a project, unless the server is older and cannot sort: newest first, oldest first, last added first, and by file name. Without a choice, the newest photos SHALL come first, and in the photos of a project those that were added last. The order SHALL count for all photos of the list, also those that are not loaded yet. The results of a search by meaning keep their own order. Photos that are only on the phone have nothing but a date, so they SHALL appear only while the newest photos come first.

#### Scenario: File name
- **WHEN** a user sorts a library with 9,000 photos by file name
- **THEN** the first photo is the one whose name comes first among all 9,000

#### Scenario: Without phone photos
- **WHEN** a user leaves out the photos of the phone and sorts by file name
- **THEN** all other photos of the account are listed by name, and none of the phone

#### Scenario: Coming back
- **WHEN** a user leaves the library and comes back within a few minutes
- **THEN** the photos have the same order as before

### Requirement: Active filters stay visible
As long as a search or filter narrows down the library, it SHALL say so above the photos, name each filter and the number of photos, and offer to remove one filter or all at once, without opening the filters. An open filter panel shows this itself. On screens lower than 500 px, the marked filter button and a button beside it that removes all filters SHALL take the place of this row.

#### Scenario: Forgotten filter
- **WHEN** a user filters by RAW and 3 stars, closes the filters and comes back from another page
- **THEN** both filters are named above the photos, and one tap on "Clear all" shows all photos

#### Scenario: Remove one filter
- **WHEN** a user removes RAW from the filters above the photos
- **THEN** the photos with 3 stars and up of all types are shown

### Requirement: Browse by folder
The library SHALL offer the folders the photos were imported from as a tree. A folder SHALL show its photos and those of all folders below it. The search SHALL find photos by the names of their folders.

#### Scenario: A month
- **WHEN** a user chooses the folder "05" in "2026"
- **THEN** the photos of "2026/05" and of the folders in it are shown

#### Scenario: Originals only
- **WHEN** a user filters by "Originals only"
- **THEN** no photo that is marked as an export is shown

### Requirement: Smart albums
A user SHALL be able to save a search with filters under a name, open it and delete it. An album SHALL show the photos that match when it is opened. Albums belong to the user and MUST NOT be visible to others. On wide screens, they SHALL be in sight above the photos without opening the filters. On phones, they SHALL be there while the filters are open or something is searched or filtered, so that the controls take no third row otherwise; on screens lower than 500 px, only while the filters are open.

#### Scenario: Albums on a phone
- **WHEN** a user with albums opens the library on a phone upright, and nothing is searched or filtered
- **THEN** the controls above the photos take two rows, and the albums appear with "Filters"

#### Scenario: Albums while the library is offline
- **WHEN** the photos are in sight and the album row opens without a connection
- **THEN** albums already loaded stay usable. If the first answer is missing, the row says that the albums will load automatically when the connection returns
- **AND** the albums appear without reloading the library. If the request fails, "Try again" requests only the albums

#### Scenario: New photo
- **WHEN** a photo that matches an album is imported after the album was saved
- **THEN** the album shows it

#### Scenario: Same name
- **WHEN** a user saves filters under a name that one of their albums has
- **THEN** the filters of that album are replaced

#### Scenario: Delete
- **WHEN** a user deletes an album
- **THEN** its photos stay in the library

#### Scenario: Nothing to save
- **WHEN** no search and no filter is set, or the photos were searched by their meaning
- **THEN** saving is not offered

### Requirement: Map
The library SHALL show on a map where photos were taken, from the metadata of the files or as the user chose, and list the photos of the visible part. The user SHALL be able to filter the library by this part. Places MUST NOT be visible to other accounts, and the map MUST NOT ask other servers unless the operator chose one.

#### Scenario: Photos close to each other
- **WHEN** several photos are so close that their markers would cover each other
- **THEN** one marker shows their number, and choosing it goes closer

#### Scenario: Names of towns
- **WHEN** the interface is in German
- **THEN** the map says "Rom" and "München"
- **AND** searching for a town finds it by its German and by its English name, in every language

#### Scenario: From the map to the library
- **WHEN** a user chooses "Show in library"
- **THEN** the library shows only the photos of the visible part, until the user removes this filter

#### Scenario: No place in the file
- **WHEN** a file has no place, or the camera wrote zeros because it had no signal
- **THEN** the photo is not on the map

#### Scenario: Photos of earlier versions
- **WHEN** Arciva is updated from a version without the map
- **THEN** the photos that are already there appear on it, without importing them again

### Requirement: Choose the place
A user SHALL be able to choose where one or many own photos were taken: on a map, by the name of a town, by coordinates, or from GPS tracks in GPX files. They SHALL be able to remove the place and to return to the one in the file. The original file MUST NOT change. Both files of a JPEG and RAW pair SHALL get the same place. Searching for a town MUST NOT ask other servers.

#### Scenario: Photos without a place
- **WHEN** a user selects 40 photos and chooses a town
- **THEN** all of them are on the map there, and one undo restores the previous places

#### Scenario: Track
- **WHEN** a user chooses a GPX file and the time zone of the camera
- **THEN** each photo gets the place between the two track points around its capture time, and the user is told how many photos stayed the same

#### Scenario: No track point near
- **WHEN** the nearest track point is more than 15 minutes away, and the device did not rest at one place
- **THEN** the photo stays as it is

#### Scenario: Photo with a place
- **WHEN** a photo has a place already and the user did not choose to replace it
- **THEN** the track does not change it

#### Scenario: Photo of somebody else
- **WHEN** a request contains a photo of another account
- **THEN** this photo is not changed

### Requirement: Open a photo from the library
The library SHALL show the photo as imported, with turns that apply everywhere and without applying any project's edits. This also applies when browsing a single project in the library. For a photo that belongs to a project, the large view SHALL explain the difference, name every project and indicate known edits using the project references already loaded with the photo. It MUST NOT request individual projects or their previews to do so.

#### Scenario: One project
- **WHEN** a user opens a photo edited in a single project
- **THEN** the viewer identifies the original without project edits and offers that project's version
- **AND** choosing it opens that photo with the project's edits, even if another photo was open there last

#### Scenario: Different edits in several projects
- **WHEN** two of four projects have different edits of a photo
- **THEN** the library applies neither and identifies both edited versions by project
- **AND** all four are reachable on a phone and a desktop, including from the photo menu
- **AND** choosing the fourth opens the same photo in that project

#### Scenario: A stacked pair
- **WHEN** a user opens a RAW and JPEG pair and chooses a project
- **THEN** the project opens its version of the shot, even if it contains only one of the files

#### Scenario: The project has not shown the photo yet
- **WHEN** a user follows a photo link and the project has only loaded the first page
- **THEN** it waits for the requested photo before opening the detail view
- **AND** if the photo is hidden as rejected, the project reveals it without changing its mark

#### Scenario: Back on a phone
- **WHEN** a user uses the back gesture in the large view
- **THEN** the library is shown at the same position

### Requirement: Add library photos to a project
When a user adds photos from the library to a project, the library SHALL offer every photo that the project does not contain yet.

#### Scenario: Photo already in the project
- **WHEN** the project contains a photo
- **THEN** the photo is marked as added and cannot be selected

#### Scenario: Half of a pair is missing
- **WHEN** the project contains only the RAW or only the JPEG file of a pair
- **THEN** the pair can be selected and only the missing file is added

#### Scenario: All photos of a day
- **WHEN** a user chooses a day and "Select all", or presses Ctrl + A, and all photos of the day are loaded
- **THEN** all photos of the day that the project does not contain are selected, photos selected before stay selected, and "Select none" takes the photos of the day out again

#### Scenario: Range
- **WHEN** a user clicks a photo and then another one with Shift
- **THEN** both and all photos between them are selected, except those the project contains

### Requirement: Projects of any size
A project SHALL show all of its photos, regardless of their number.

#### Scenario: More than 1,000 photos
- **WHEN** a user opens a project with 5,000 photos
- **THEN** all 5,000 are in the grid, in the date filter and in the total

### Requirement: Response time with many photos
Listing photos SHALL use indexes and SHALL NOT read data that the list does not show.

#### Scenario: Library with 5,000 photos on a Raspberry Pi 5
- **WHEN** a client requests the first page of the library
- **THEN** the server answers within 200 ms

#### Scenario: Library with 30,000 photos
- **WHEN** a user opens a library with 30,000 photos on a Raspberry Pi 5
- **THEN** the first page has the same limit of 200 ms, and the page only draws the tiles near the screen

#### Scenario: Library with 300,000 photos
- **WHEN** a user opens a library with 300,000 photos on a Raspberry Pi 5
- **THEN** the first photos are shown within about a second
- **AND** when both sides support direct jumps, the unfiltered server library with newest photos first and pairs shown separately loads only windows near the destination
- **AND** otherwise the remaining positions follow in one compact request

#### Scenario: Positions change
- **WHEN** a photo is imported, deleted or moved in the order between two requests
- **THEN** the client never combines positions from different revisions or accounts

#### Scenario: Select over a gap
- **WHEN** a range or all photos are selected with windows missing
- **THEN** the selection includes every matching photo or stops if its scope cannot be verified

#### Scenario: Covers and trash
- **WHEN** a user opens the overview of projects or the trash
- **THEN** the server finds the chosen covers, the picks and the deleted photos without reading all others

#### Scenario: Update of a large library
- **WHEN** a new version adds an index to a library that has statistics of its tables
- **THEN** the index gets its statistics with the update, so that no list becomes slower

#### Scenario: Scroll through a grid
- **WHEN** a user scrolls through the library or a project
- **THEN** only tiles that come near the screen are rendered, and those that are there already stay as they are

#### Scenario: Photos of a very long list
- **WHEN** a user jumps to photos in a list that was loaded without details
- **THEN** names, pictures and projects are only loaded for the photos on the screen, and the tiles show their date until then

#### Scenario: Photos by their stars in a large library
- **WHEN** a client counts or lists the photos with four stars and up of 60,000 photos on a Raspberry Pi 5, also before the database has counted anything
- **THEN** the number and each page arrive within three seconds

#### Scenario: Statistics of the database
- **WHEN** any table has grown or shrunk a lot since the database counted its rows, such as the links to projects or what the AI says about the photos, or a week has passed
- **THEN** the worker lets it count again, so that it keeps choosing the right index

#### Scenario: Statistics during a large import
- **WHEN** another 1,000 photos have been imported
- **THEN** the worker looks at the tables again before it goes on with the photos that wait

#### Scenario: Update of an existing installation
- **WHEN** a version with a new index starts with an older database
- **THEN** the index is created and no data changes

### Requirement: Only changes are loaded
An open list SHALL ask for the photos that changed instead of loading itself again, and SHALL keep its position. The answer SHALL only name photos of the account that asks.

#### Scenario: Import with an open library
- **WHEN** photos are imported while a library with 30,000 photos is open
- **THEN** only the new photos are loaded, and they appear in their place

#### Scenario: One question for everything
- **WHEN** a page stays open
- **THEN** it regularly asks one question, whose answer has the changed photos and the state of the import and of the assistant

#### Scenario: Large library
- **WHEN** a page asks for changes in a library with 50,000 photos
- **THEN** the server finds the answer in indexes, and does not read each photo or the text of each analysis

#### Scenario: Very many changes
- **WHEN** more photos changed than one answer can name
- **THEN** the answer says so, and the list is loaded again

#### Scenario: Hidden page
- **WHEN** the page is not visible
- **THEN** it does not ask, and catches up when it is shown again

### Requirement: Jump to a date
When a list sorted by date is much longer than the screen, the library SHALL offer a handle that leads to any position in the list, and that names the date of the photos while scrolling. The handle SHALL name the next finer unit below what all photos of the list share, so that it does not repeat the title of the list: month and year for photos of several years, the month for photos of one year, weekday and day for photos of one month, and the time for photos of one day. A chosen year, month or day SHALL decide this at once, whatever photos are in it. Without one, the dates of all photos of the list SHALL decide once the whole list is loaded; until then, the handle SHALL name month and year. To a screen reader, the handle SHALL name the complete date. The handle SHALL lie beside the scrollbar, not on it.

#### Scenario: Old photo on a phone
- **WHEN** a user drags the handle to the end of a library with 5,000 photos of several years
- **THEN** the oldest photos and their month and year are shown

#### Scenario: Year chosen
- **WHEN** a user has chosen the year 2026 and scrolls
- **THEN** the handle names the month, such as "August"

#### Scenario: Month chosen
- **WHEN** a user has chosen August 2026 and scrolls
- **THEN** the handle names weekday and day, such as "Tue 18"

#### Scenario: Day chosen
- **WHEN** a user has chosen 18 August 2026 and scrolls
- **THEN** the handle names the time, such as "14:10"

#### Scenario: All photos of one day
- **WHEN** all photos of a list were taken on one day, such as those of a folder or of a search, and the list is loaded
- **THEN** the handle names the time

#### Scenario: Older photos still load
- **WHEN** no date is chosen and older photos of the list are still loading
- **THEN** the handle names month and year

#### Scenario: Screen reader
- **WHEN** the handle shows "14:10" and a screen reader reads it
- **THEN** it says the complete date, such as "18 August 2026, 14:10"

#### Scenario: Scrollbar
- **WHEN** the list has a scrollbar of its own, as on a desktop
- **THEN** the handle lies beside it, and both can be dragged

#### Scenario: Photos at the destination
- **WHEN** a user drags the handle across half of the library within a second
- **THEN** only the photos at the destination are loaded and shown

#### Scenario: Few photos
- **WHEN** the photos fill less than three screens
- **THEN** there is no handle

#### Scenario: Keyboard
- **WHEN** the handle has the focus and a user presses End
- **THEN** the oldest photos are shown

#### Scenario: Older photos cannot be loaded
- **WHEN** the connection fails while older photos load
- **THEN** the loaded photos stay, a message offers to try again, and scrolling sends no more requests

### Requirement: Import day
Photos without a capture date SHALL be grouped and filtered by the day of their import in the time zone of the server.

#### Scenario: Import after midnight
- **WHEN** a photo without a capture date is imported at 00:10 local time
- **THEN** the date list shows it under this day

### Requirement: Search what is known about a photo
The search SHALL cover file name, project name, project tags, camera, lens, keywords, title, description and date of a photo. With several words, a photo SHALL match each of them. Articles, prepositions and the like, in English and German, SHALL NOT count unless nothing else was typed. The singular SHALL also find the plural and the other way round, in English and for frequent German words.

#### Scenario: Camera and month
- **WHEN** a user searches for "fujifilm may 2024"
- **THEN** only photos taken with a Fujifilm camera in May 2024 are shown

#### Scenario: Question instead of words
- **WHEN** a user searches for "Women on a cliff" or "die women auf dem cliff"
- **THEN** all photos are found that "woman cliff" finds

#### Scenario: Parts of other words
- **WHEN** a user searches for "cats"
- **THEN** a photo with "cat" is found, but none that only has "location"

#### Scenario: Name of a month
- **WHEN** a user searches for "Mai 2024", "May 2024" or "März"
- **THEN** the photos of this month are shown, whatever the language of the interface is

#### Scenario: Accents
- **WHEN** a user searches for "umlaut" or "ümläut"
- **THEN** a photo named "Ümläut.jpg" is found both times, also if an earlier version imported it

#### Scenario: Dates in one language
- **WHEN** the browser speaks another language than the interface
- **THEN** all dates are in the language of the interface

#### Scenario: Project and file name
- **WHEN** a user searches for a word of a project name and a part of a file name
- **THEN** the photos of that project with this file name are shown

#### Scenario: Photos imported before
- **WHEN** a version with this search starts with an older database
- **THEN** the photos already imported can be found by camera and lens

### Requirement: Filter by camera and lens
The filters SHALL offer the cameras and lenses of the photos in the library with the number of photos, and SHALL leave out a choice that the library has no values for.

#### Scenario: One camera
- **WHEN** a user chooses a camera
- **THEN** only photos taken with it are shown

#### Scenario: No metadata
- **WHEN** no photo in the library names a camera
- **THEN** the filters have no choice of cameras

#### Scenario: From the filters to the photos
- **WHEN** a user has chosen filters on a phone, upright or sideways
- **THEN** a button on the screen names the number of photos and closes the filters

### Requirement: From the library to a project
The library SHALL add selected photos, and an open photo, to an existing or a new project without leaving the library.

#### Scenario: Selected photos
- **WHEN** a user selects photos, chooses "Add to project" and picks a project
- **THEN** the photos are in the project, and a message names it, leads to it and offers to undo it

#### Scenario: New project
- **WHEN** a user enters the name of a new project instead
- **THEN** the project is created with the photos

#### Scenario: Open photo
- **WHEN** a user adds the open photo to a project
- **THEN** the project appears below the photo

#### Scenario: Already in the project
- **WHEN** a project contains all of the photos
- **THEN** it cannot be picked and says so

#### Scenario: Ratings and edits
- **WHEN** a photo is in another project and the user keeps ratings and edits
- **THEN** it has the rating and the edits of the project it was added to last

#### Scenario: Many photos
- **WHEN** 500 photos are added to a project on a Raspberry Pi 5
- **THEN** the server needs less than one second

### Requirement: Select photos of the library
The library SHALL show which photos are selected and which can be, and SHALL offer to select all of them with one action.

#### Scenario: Select all
- **WHEN** a user starts to select, taps "Select all" and all photos of the source are loaded
- **THEN** all photos that match the filters are selected

#### Scenario: Too many at once
- **WHEN** a user selects more than 20,000 photos and chooses an action
- **THEN** a message says how many are possible, and no photo changes

#### Scenario: Keyboard
- **WHEN** a user presses Ctrl + A in the library
- **THEN** all photos are selected instead of the text of the page

#### Scenario: Phone
- **WHEN** photos are selected on a phone
- **THEN** the selection bar replaces the navigation at the bottom, or on the left when the phone is on its side
- **AND** it shows at most five buttons with an icon and text, keeping the available actions in the order "Add", "Export", "Turn", "More" and "Trash"
- **AND** other actions such as "Use AI ratings" are in "More"

#### Scenario: Turn selected photos on a phone
- **WHEN** a user taps "Turn" in the selection bar
- **THEN** "Turn left", "Turn right" and "Turn upright" are offered together without opening "More"

### Requirement: Zoom in the library
The photo viewer of the library SHALL magnify a photo with a pinch, a double tap or double click, the mouse wheel, and the keys "+" and "-", around the place where the fingers or the pointer are. The controls of the viewer SHALL keep their size. A magnified photo SHALL show the real pixels of the original as soon as they have arrived.

#### Scenario: Double tap
- **WHEN** a user double taps a place of the photo
- **THEN** the photo is magnified and that place stays below the finger
- **AND** another double tap shows the whole photo again

#### Scenario: Look around
- **WHEN** a user drags a magnified photo with one finger or the mouse
- **THEN** the photo moves up to its edges, and no other photo is shown

#### Scenario: Next photo
- **WHEN** a user goes to another photo while one is magnified
- **THEN** the other photo is shown as a whole

#### Scenario: Keyboard
- **WHEN** a user presses "+", "-" or "0" in the viewer
- **THEN** the photo is magnified, reduced, or shown as a whole

### Requirement: Export and share in the library
The library SHALL offer to export the selected photos and the photo in the viewer, on phones including the share sheet of the device.

#### Scenario: Selected photos
- **WHEN** photos of the library are selected
- **THEN** "Export" is among the actions, on a phone at the bottom of the screen

#### Scenario: One photo
- **WHEN** a user chooses "Export" or presses E in the viewer
- **THEN** the export dialog opens for this photo

### Requirement: Details in the library
The viewer of the library SHALL show capture date, camera, lens and exposure of a photo on request, and all data of its file.

#### Scenario: Open the details
- **WHEN** a user chooses "Info" or presses I in the viewer
- **THEN** capture date, camera, lens, exposure, dimensions, name and size of the file are shown as far as they are known

#### Scenario: Wrong date
- **WHEN** a user chooses the capture date in the details
- **THEN** the date can be changed

#### Scenario: Phone held upright
- **WHEN** a photo is open on a phone that is 360 px wide
- **THEN** its date and its position in the library are readable completely

### Requirement: Texts of photos
A user SHALL be able to change title, caption, keywords and copyright of one or many of their photos, in the library and in projects. The texts apply to the photo everywhere and to both files of a RAW and JPEG pair. The search SHALL find them, and no longer what they replace. The original file MUST NOT be changed.

#### Scenario: Several photos
- **WHEN** a user selects photos, fills in the copyright and adds a keyword
- **THEN** all of them have this copyright, the keyword is added to those each photo had, and title and caption stay as they were

#### Scenario: Remove a text of the file
- **WHEN** a user empties the title of a photo whose file has one
- **THEN** the photo has no title, and the search does not find the old one

#### Scenario: Undo
- **WHEN** a user takes the change back
- **THEN** every photo has the texts it had before

#### Scenario: Caption by the AI
- **WHEN** a user wrote or emptied the caption and the AI describes the photo afterwards
- **THEN** the caption of the user stays

### Requirement: Similar photos
The library SHALL lead to a page that shows groups of photos that show nearly the same, the newest first, and SHALL suggest one photo of each group. It SHALL NOT remove or mark photos on its own.

Photos SHALL be compared in the background, each photo once, and the result SHALL be kept, also over a restart of the server. Opening the page SHALL NOT start a comparison. While photos wait, the page SHALL say how many of them are compared, and SHALL show the groups found so far.

#### Scenario: Several shots of a scene
- **WHEN** the library has several shots of one scene
- **THEN** they form one group, and photos of other scenes are not in it

#### Scenario: RAW and JPEG
- **WHEN** a shot has a RAW and a JPEG file
- **THEN** both count as one photo, and go to the trash together

#### Scenario: Exported photo
- **WHEN** an export looks like its original
- **THEN** they form no group, so that the original is not suggested for the trash

#### Scenario: Keep the best
- **WHEN** a user chooses "Mark the others" and moves the marked photos to the trash
- **THEN** only the suggested photo stays, and one step brings the others back

#### Scenario: All of them stay
- **WHEN** a user chooses "Keep all" for a group
- **THEN** the group does not appear again until another photo joins it, on every device, and one step brings it back

#### Scenario: Many groups
- **WHEN** there are more groups than are shown
- **THEN** a button shows more of them, without finishing the first ones

#### Scenario: Nothing similar
- **WHEN** all photos are compared and none are similar
- **THEN** the page says so and leads back to the library

#### Scenario: Still comparing
- **WHEN** a user opens the page while 1,200 of 4,000 photos are compared
- **THEN** the page says "1,200 of 4,000 photos compared" with a bar, shows the groups found so far, and brings itself up to date

#### Scenario: New photos
- **WHEN** 100 photos are imported into a library of 20,000 compared photos
- **THEN** only the 100 are compared with the others, and the groups of the others stay

#### Scenario: Large library on a Raspberry Pi 5
- **WHEN** a user opens the page for a library with 20,000 photos on a Raspberry Pi 5 that has no other work, whether or not they are compared
- **THEN** the page answers within one second

#### Scenario: Another account
- **WHEN** two accounts have photos of the same scene
- **THEN** neither sees a group or a number of the other

### Requirement: Look closely at similar photos
A photo of a group SHALL open in a large view that steps through the shots of the group and keeps the magnified place.

The strip of shots SHALL mark the suggested photo with a star regardless of the device font. Selecting that photo for the trash SHALL replace the star with a tick. The accessible name of the thumbnail button SHALL say whether the photo is suggested or selected.

#### Scenario: Select the suggested shot
- **WHEN** a user selects the suggested shot in the large view
- **THEN** its thumbnail shows a tick and its button says "Selected" in place of "Suggested"

#### Scenario: Same detail
- **WHEN** a user magnifies a detail and goes to the next shot
- **THEN** the same place is shown at the same size

#### Scenario: The project has not shown the photo yet
- **WHEN** a user follows a photo link and the project has only loaded the first page
- **THEN** it waits for the requested photo before opening the detail view
- **AND** if the photo is hidden as rejected, the project reveals it without changing its mark

#### Scenario: Back on a phone
- **WHEN** a user uses the back gesture in the large view
- **THEN** the groups are shown with the marks as they were

### Requirement: Filter library photos by client feedback
The server-backed library SHALL apply the same visitor, rating, selection and comment conditions as the project before pagination and counts. A comparison with a saved personal rating SHALL identify one project and use that project's rating on the matched file. Without a personal criterion, photos with no project SHALL also be eligible.

#### Scenario: Later page
- **WHEN** only a photo beyond the first unfiltered page has a one-star client rating and an open mark from the same visitor
- **THEN** the filtered first page contains that photo and the total is one

#### Scenario: Different project ratings
- **WHEN** the owner gave a photo five stars in Portfolio and two in Delivery and a visitor gave it one
- **THEN** an exact five-to-one comparison finds it in Portfolio and excludes it in Delivery
- **AND** the active filter names the comparison project

### Requirement: Save the feedback criteria
A smart album SHALL retain the chosen feedback conditions and account-scoped references and evaluate them again when opened. An unavailable scope SHALL be explained without silently broadening results.

#### Scenario: Finished work
- **WHEN** the owner finishes a photo's last marked request and reopens an album limited to open marked requests
- **THEN** the photo is absent unless another comment satisfies the complete filter

#### Scenario: Gallery no longer available
- **WHEN** a saved album names a gallery that has since been deleted
- **THEN** it offers to change the filter and shows no other gallery's feedback in its place
