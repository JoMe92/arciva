# project-photo-list Specification

## Purpose
Find a photo quickly in a project of any size: by search, order and date, without losing the photo that is open.

## Requirements

### Requirement: Find photos in a project
A project SHALL offer a search and a choice of camera and lens, which follow the rules of the library and combine with the other filters.

#### Scenario: Search
- **WHEN** a user searches a project for "fujifilm may 2024"
- **THEN** only photos of this project taken with a Fujifilm camera in May 2024 are shown

#### Scenario: Number of photos
- **WHEN** a user changes filters
- **THEN** a button in the filters names the number of matching photos and leads to them

#### Scenario: Pair of RAW and JPEG
- **WHEN** one photo of a stacked pair matches
- **THEN** the pair is shown

#### Scenario: Search fails
- **WHEN** the server cannot be reached
- **THEN** the filters say that the search is not applied

### Requirement: Active filters stay visible
As long as filters of a project are active, the project SHALL name them above its photos with the number of photos shown and of all photos, and offer to remove one filter or all at once, without opening the filters. This also applies to an open photo on a desktop. On screens lower than 500 px, a button in the header SHALL remove all filters instead.

#### Scenario: Filter in the grid
- **WHEN** a user shows only picks and 4 of 23 photos remain
- **THEN** "4 of 23 photos" and "Picks only" are above the photos, and "Clear all" shows all photos again

#### Scenario: No filter
- **WHEN** the filters are as at the first visit, with rejected photos hidden
- **THEN** nothing is shown above the photos

### Requirement: Order of photos
A project SHALL show its photos in one of these orders: newest first, oldest first, last added first, by name. Without a capture date, the import date counts. The order SHALL be shown and changed above the photos, not among the filters, as it hides none of them.

#### Scenario: First visit
- **WHEN** a user opens a project
- **THEN** the newest photos come first

#### Scenario: Another date
- **WHEN** the capture date of a photo changes, by the user, the import or a correction
- **THEN** the photo has its new place in every project it is in

#### Scenario: Next visit
- **WHEN** a user has chosen another order and opens a project later
- **THEN** the order is the chosen one

#### Scenario: Large project
- **WHEN** a user changes the order of a project with 5,000 photos
- **THEN** only the order is loaded, not the photos again

#### Scenario: Order not available
- **WHEN** the server cannot be reached
- **THEN** the photos keep their order and a text above them says so

### Requirement: Choose a year, a month or a day
The dates of a project SHALL be offered as years, their months and their days. Choosing one of them SHALL show only its photos and SHALL combine with the other filters, and choosing it again SHALL show all photos. Opening a year or a month to see what it consists of SHALL NOT change which photos are shown.

#### Scenario: Month
- **WHEN** a user chooses August in a project with the photos of a whole year
- **THEN** all photos of August are shown, without choosing its days

#### Scenario: Year
- **WHEN** a user chooses a year
- **THEN** all photos of that year are shown

#### Scenario: Select a month
- **WHEN** a month is chosen and a user presses Ctrl + A
- **THEN** the photos of this month are selected, and no others

#### Scenario: Load the page again
- **WHEN** a user loads the project again while a month is chosen
- **THEN** the month is still chosen, and the list of dates shows it

### Requirement: Jump to a date in a project
A long list of photos sorted by date SHALL have the same handle as the library. It SHALL name the date by the same rule, from the dates of the photos in the list.

#### Scenario: Old photo on a phone
- **WHEN** a user drags the handle to the end of a project with 5,000 photos of several years
- **THEN** the oldest photos and their month and year are shown, and photos passed are not loaded

#### Scenario: Project of one day
- **WHEN** all photos of a project were taken on one day
- **THEN** the handle names the time, such as "14:10"

#### Scenario: Day chosen in a project
- **WHEN** a user has chosen a day of a project with photos of several months
- **THEN** the handle names the time

### Requirement: The open photo stays
The open photo SHALL stay open when the list changes and still contains it.

#### Scenario: Filter with an open photo
- **WHEN** a photo is open and a filter removes photos before it
- **THEN** the same photo is open

### Requirement: Pairs are found when photos change
The RAW and the JPEG file of a shot SHALL become a pair when they arrive in a project, come back, are removed, or get another name. Reading a project SHALL NOT look for pairs. Only files with the same name as a changed one SHALL be compared.

#### Scenario: Files arrive one after the other or at the same time
- **WHEN** both files of a shot are imported, in any order
- **THEN** they are a pair as soon as both are in the project

#### Scenario: The AI rates a photo
- **WHEN** a photo changes in another way, such as an AI rating
- **THEN** no pairs are looked for

#### Scenario: Names that exist several times
- **WHEN** a project has several JPEG or several RAW files with the same name in the same folder
- **THEN** they stay single photos, and the log has one line with the number of such names

#### Scenario: Libraries of earlier versions
- **WHEN** photos arrived before the update, but their project was not opened since
- **THEN** the worker finds their pairs after its next start

### Requirement: Large projects open quickly
The first photos of a project SHALL be shown without waiting for the complete list. On a Raspberry Pi 5, the server SHALL create the complete list of 5,000 photos in less than half a second.

The list SHALL NOT read the metadata of photos. The first photos SHALL be found without reading the rest of the project, in the orders newest, oldest and last added.

#### Scenario: Open a large project
- **WHEN** a user opens a project with 5,000 photos
- **THEN** the first photos are shown before the complete list has arrived

#### Scenario: Changes
- **WHEN** photos of an open project are imported, developed or analyzed
- **THEN** only these photos are loaded, and a rating given meanwhile is not taken back

#### Scenario: Pairs and adjustments
- **WHEN** a project contains pairs of RAW and JPEG, turned photos and adjustments
- **THEN** the list names them like the answers for single photos do

### Requirement: One request for the list at a time
A window SHALL have at most one running request for the complete list of a project. Whoever asks for the list meanwhile SHALL get the next answer, because the running one can be older than their change. Leaving the project SHALL end its requests.

The server does not notice that a request was ended, and still creates the whole answer. A window therefore MUST NOT ask again to replace a running request.

#### Scenario: Leave and come back
- **WHEN** a user opens a large project, leaves it before the list is complete, and opens it again
- **THEN** the first request has ended, and one new request is running

#### Scenario: Several changes at once
- **WHEN** three parts of a page ask for the list while it is loading
- **THEN** one more request follows, and all three get its answer

### Requirement: Say what is still loading
Until the list of a project is complete, the project SHALL say so. It SHALL NOT say that a project has no photos before the server has said it, and SHALL mark every number of photos that can still grow. Files and photos are counted apart, as RAW and JPEG of a shot can be one photo.

#### Scenario: Slow server
- **WHEN** a user opens a project and the first answer takes long
- **THEN** grey tiles are shown with "Loading photos…", and not "No photos in this project yet"

#### Scenario: First photos
- **WHEN** the first 200 files of 10,900 are there, which are 101 photos
- **THEN** "200 of 10,900 files loaded" is above the photos, and the position is "1 of 101 so far", on phones and desktops
- **AND** a bar shows the same file count, with elapsed seconds during a longer wait
- **AND** an unknown total is shown without a guessed percentage

#### Scenario: Empty project
- **WHEN** the server says that a project has no photos
- **THEN** the project offers to import some

#### Scenario: Photos cannot be loaded
- **WHEN** the first answer fails
- **THEN** the project says that the photos could not be loaded and offers to try again, and not that there are none

#### Scenario: Project that does not exist
- **WHEN** a user opens the link of a project that was deleted, belongs to another account or never existed
- **THEN** the page says that the project does not exist, does not tell which of these is the case, and leads to the projects and the library

#### Scenario: Name that is not known yet
- **WHEN** the details of a project are still loading
- **THEN** the header and the title of the window do not show its ID

### Requirement: Nothing works on a part unnoticed
What applies to all photos of a project SHALL wait until all are known, or say that some are missing.

#### Scenario: Select all
- **WHEN** a user selects all photos, prints or shares all, or develops all scans, before the list is complete
- **THEN** nothing is selected or sent, and a message says that not all photos are loaded yet

#### Scenario: Export
- **WHEN** a user opens the export of all photos before the list is complete
- **THEN** the export can start as soon as all photos are known, and names their number then

#### Scenario: Filters
- **WHEN** filters are active before the list is complete
- **THEN** the numbers say "so far", and without a match the project says that not all photos are loaded yet

#### Scenario: Dates
- **WHEN** the list is not complete
- **THEN** the dates in the sidebar are marked as those of the photos loaded so far, a chosen year, month or day stays chosen, and the handle for dates is not shown

#### Scenario: Numbers of the dates
- **WHEN** RAW and JPEG files are shown as one photo
- **THEN** the numbers next to the dates count photos like the grid, and not files

### Requirement: Feedback from shared galleries
The project SHALL mark photos with the number of open visitor comments and offer filters for open requests, photos with visitor comments and photos selected by clients. Each SHALL combine with the other project filters. Only photos still in the project and in the owner's galleries SHALL count.

#### Scenario: A new project from a selection
- **WHEN** the owner adds photos selected by a visitor to another project
- **THEN** the same photos show the same requests there, including comments from galleries shared from the library

#### Scenario: Last request done
- **WHEN** the owner closes the last visitor comment on a photo
- **THEN** it leaves the open requests filter and remains under photos with comments, even after an answer by the owner

#### Scenario: Other account
- **WHEN** another account asks for a project's gallery feedback
- **THEN** the project is not found

### Requirement: Load slider values on demand

The workspace SHALL keep the compact edits of the complete project and expand them
for the open photo, the photos being drawn and their neighbours, or when an action
needs them. Reuse of expanded values SHALL be bounded independently of list length.
Eviction MUST NOT discard an edit, its conflict base or an undo step.

#### Scenario: An edited photo at the end of the project

- **WHEN** a project of 50,000 files opens and a user jumps to the last photo
- **THEN** the grid and the open photo have the right crop and edits without expanding
  the slider values of all intervening photos

#### Scenario: Apply a change beyond the visible window

- **WHEN** a selection larger than the cache gets a new exposure
- **THEN** each photo keeps its own framing, repairs and layers, and one undo restores
  the whole selection

#### Scenario: Resume with a change waiting for the server

- **WHEN** the workspace opens a kept project with changes still waiting for this account
- **THEN** these edits take precedence over the kept recipes, including a reset, and
  the server can still resolve a conflict against the original base

### Requirement: Reuse the project calendar across ratings
The workspace SHALL reuse the calendar when only marks change. The calendar
SHALL count the photos represented by the grid before filtering, including a
pair only once when shown together.

#### Scenario: Rating confirmed
- **WHEN** a star is added and the server confirms the same photo and date
- **THEN** the dates are reused and filters reflect the new rating

#### Scenario: An upload finishes
- **WHEN** a RAW file becomes the visible member of a pair
- **THEN** the calendar counts the visible photo on its own date

### Requirement: Bound recent project lists
The workspace SHALL discard older lists and their conflict data together when
the recent lists exceed the budget. The current list, the immediately preceding
list and projects with waiting changes SHALL be protected.

#### Scenario: A large project is left with waiting edits
- **WHEN** the user opens several other large projects
- **THEN** the waiting changes and the values they were based on remain available

### Requirement: Compare personal and client ratings
A project SHALL allow an exact saved personal rating and an independent client rating of any rated value or exactly one, two, three, four or five stars. The comparison SHALL combine with the other project filters. The usual minimum rating filter SHALL continue to include visible AI suggestions.

#### Scenario: A disagreement
- **WHEN** a photo has five saved stars and visitors give it one and five stars
- **THEN** filtering for my five stars and a client's one star shows the photo once and identifies the one-star rating

#### Scenario: Suggested stars
- **WHEN** a photo has only a pending suggestion of five stars and a visitor gave it one
- **THEN** it matches the usual five-star minimum and fails the exact personal five-star comparison until the suggestion is accepted

#### Scenario: Only a visitor rating
- **WHEN** a visitor gives one star without choosing or commenting on the photo
- **THEN** the owner can find that photo under rated photos and see the rating in the project
- **AND** clearing the star removes this match without changing the owner's marks

### Requirement: Match the same person's feedback
All active client conditions SHALL hold for one visitor on the same numbered photo in one gallery. A user SHALL be able to limit the scope to a gallery and a visitor and combine a client rating, selection, visitor comment, marked place and completion status. Conditions on a comment SHALL hold on the same comment.

#### Scenario: Two people
- **WHEN** one visitor gives a photo one star and another marks an open request
- **THEN** the combination of one client star and an open marked comment excludes that photo even with all visitors in scope

#### Scenario: Same name
- **WHEN** two visitors have the same name or an earlier visitor used that name on an old link
- **THEN** the owner can distinguish the visits and filtering one never uses the other's feedback

#### Scenario: Two comments
- **WHEN** one person has an open text comment and a completed marked comment on the same photo
- **THEN** the photo is found by each of open requests and marked comments separately and is absent when both are required

#### Scenario: Two galleries
- **WHEN** a visitor rates a file in one gallery and a visitor with the same name and numeric ID marks it in another
- **THEN** the two pieces of feedback cannot satisfy a combined filter

#### Scenario: Stacked files
- **WHEN** only the JPEG of a pair meets every comparison condition
- **THEN** the pair appears once with the JPEG identified as the match
- **AND** a rating on the RAW alone cannot satisfy a comparison with a comment on the JPEG

### Requirement: Work on the matching request
The project SHALL show the matching visitor, gallery, stars and comments in the open photo. The owner SHALL be able to show the marked place while editing, see the remaining feedback and continue through the matches. Changes to a filter or completion status SHALL preserve work in progress.

#### Scenario: Last matching request
- **WHEN** the owner closes the last matching open request while editing
- **THEN** the count decreases after confirmation and the photo leaves the filtered grid
- **AND** the editor keeps the photo open until the user moves on, with a way to reopen the request

#### Scenario: Feedback cannot be updated
- **WHEN** a filtered view loses its connection
- **THEN** it marks the previous result as stale, preserves drafts and offers retry without reporting an empty result
