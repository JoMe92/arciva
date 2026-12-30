# photo-import Specification

## Purpose
Fast imports that keep every photo and only merge exact duplicates.

## Requirements

### Requirement: Single decode import
The import SHALL derive size, fingerprint and all derivatives from one decode in native code.

#### Scenario: Import a photo
- **WHEN** a photo is imported
- **THEN** its size, fingerprint, thumbnails and preview are stored

### Requirement: No loss of similar photos
Two photos SHALL only be merged when their files or their decoded pixels are identical. The picture that a camera puts into a RAW file SHALL NOT count as its decoded pixels, also if the file cannot be developed.

#### Scenario: Burst
- **WHEN** two nearly identical shots are imported
- **THEN** both are kept

#### Scenario: Same photo with different metadata
- **WHEN** a copy that differs only in metadata is imported
- **THEN** it is recognised as a duplicate

#### Scenario: RAW files that cannot be developed
- **WHEN** two different RAW files contain the same picture of the camera, and the server or the storage at home cannot develop them
- **THEN** both are kept, and only an identical file is recognised as a duplicate

### Requirement: Same photo in several accounts
Every account SHALL be able to import a photo regardless of the photos of other accounts. Files of one account MUST NOT be shared with another account.

#### Scenario: Second account
- **WHEN** an account imports a photo that another account already has
- **THEN** the import finishes, and both accounts have their own files

#### Scenario: Repeated import
- **WHEN** the second account imports the same photo again
- **THEN** it is recognised as a duplicate of its own photo

### Requirement: Import where the photos are shown
On phones and desktops the header SHALL offer import where available and name its destination. Files chosen from the library or the Projects page SHALL go to the library without assigning a project unless the user explicitly creates one when importing a memory card. Import from an open project SHALL add the photos to that project. An empty view SHALL offer the same destination and next step as its header.

#### Scenario: Import into a project
- **WHEN** a user opens a project grid on a phone or desktop
- **THEN** the header offers import without scrolling, opening a panel or changing tabs
- **AND** the dialog names the project and lets the user review the photos before importing them

#### Scenario: Start from Projects
- **WHEN** a user opens the import menu beside "New project" or the add menu on a phone
- **THEN** the entry names the library and explains that choosing files starts the import
- **AND** choosing photos starts the import and opens the library

#### Scenario: Library with a project filter
- **WHEN** a user imports from the library with a project filter active
- **THEN** the destination is still the library
- **AND** with a mouse the dialog offers files and folders for review, even in a narrow window
- **AND** on a touch device that can upload directly, choosing files starts the import immediately

### Requirement: Receive photos from other apps
The installed app SHALL accept photos shared from other apps and SHALL ask for their destination before importing them. Photos that wait SHALL belong to the account that was logged in when they were shared, also after its login has expired, and MUST NOT be shown to another account. After a week, or when this account logs out, they SHALL be deleted.

#### Scenario: Into a project
- **WHEN** a user shares three photos from the gallery and chooses a project
- **THEN** they are imported into this project and the project opens

#### Scenario: New project
- **WHEN** a user enters a name for a new project
- **THEN** the project is created and receives the photos

#### Scenario: Not signed in
- **WHEN** photos are shared while the user is signed out
- **THEN** they are offered for import after signing in

#### Scenario: Another account in the same browser
- **WHEN** a user shares photos, the login expires, and another account logs in
- **THEN** the other account does not see them, and they are there again when the first one logs in

#### Scenario: Kept by an earlier version
- **WHEN** photos wait in a browser, and nobody knows whose they are
- **THEN** no account sees them, and the page for the import says how many have to be shared again

#### Scenario: Upload fails
- **WHEN** the connection breaks during the import
- **THEN** the photos that are missing stay on the page and can be tried again

#### Scenario: An interrupted handoff
- **WHEN** an older read finishes after a newer one or the phone fails to return or clear the waiting files
- **THEN** the older result cannot replace the current batch, read errors offer retry and a failed cancellation preserves the destination and inputs

### Requirement: Capture date from the camera
The capture date SHALL be the time at which the camera took the photo. The time of the last change SHALL only be used if the file has no other date.

#### Scenario: Edited later
- **WHEN** a photo taken in 2020 and changed in 2024 is imported
- **THEN** its capture date is in 2020

#### Scenario: Imported before
- **WHEN** a photo was imported with the date of its last change and the worker starts
- **THEN** its capture date is corrected

### Requirement: Photos as phones take them
The system SHALL read HEIC, HEIF, HIF and AVIF photos, upright and with their color profile, and treat them like any other photo. The original SHALL be kept unchanged.

#### Scenario: Photo of an iPhone
- **WHEN** a user imports a HEIC photo that was taken upright
- **THEN** it is shown upright, with the date it was taken, and can be magnified and adjusted

#### Scenario: Export
- **WHEN** a user exports a HEIC photo as a JPEG in full size
- **THEN** the file has all pixels of the original

#### Scenario: Imported before
- **WHEN** a version that reads HEIC starts for the first time
- **THEN** HEIC photos without a picture get one

#### Scenario: Damaged file
- **WHEN** a HEIC file cannot be read
- **THEN** the import of the other photos goes on, and the file is kept with a warning

### Requirement: Choose photos for a project
The import SHALL show each chosen photo once and let the user take photos out before importing them. Folders and drag and drop SHALL only be offered on devices with a mouse. Files that are neither photos nor videos SHALL be left out.

#### Scenario: On a phone
- **WHEN** a user taps "From this device" and chooses twelve photos in the gallery
- **THEN** the twelve photos are shown and one tap imports them

#### Scenario: Folder with other files
- **WHEN** a user drops a folder with photos and a text file
- **THEN** the photos are shown, and the dialog says that one file was left out

### Requirement: Import a folder with all folders in it
On devices with a mouse, the library and projects SHALL import all photos, RAW files and videos of a chosen or dropped folder and of all folders below it. Before the import, the folders SHALL be listed, and the user SHALL be able to leave them out. A file that cannot be read SHALL be named and SHALL NOT stop the others.

#### Scenario: A year
- **WHEN** a user chooses the folder "2026", which has a folder for each month
- **THEN** the photos, RAW files and videos of all months are imported

#### Scenario: Without one folder
- **WHEN** a user takes out the folder "2026/05/Export"
- **THEN** its files are not imported, and all others are

#### Scenario: Several paths cannot be read
- **WHEN** five files or folders cannot be read and the user adds another folder before importing
- **THEN** the user can still see every unreadable path and how to try again
- **AND** choosing a path again removes its warning if it can now be read
- **AND** the readable photos can be imported without those that could not be read

### Requirement: Reading a folder is visible
From the moment a folder is chosen or dropped, the import SHALL say that it is being read. Where the browser lets the page read folders, it SHALL do so itself, show how many files were found so far and in which folder it is, and offer to cancel. If the browser asks whether the page may view the files, the import SHALL say so and why before the folder is chosen, and show that it waits until the question is answered. Otherwise it SHALL explain that the browser reads the folder and then asks a question of its own. Large folders SHALL be listed without loading their photos; photos are loaded for the tiles that are shown.

#### Scenario: Folder with 15,000 photos
- **WHEN** a user chooses a folder with 15,000 photos over HTTPS
- **THEN** the dialog shows a rising number of files until the folders are listed, and the browser does not ask whether to upload them

#### Scenario: Question of the browser
- **WHEN** a user presses "A whole folder" in Chrome over HTTPS
- **THEN** the dialog has said that the browser will ask whether the page may view the files, says what for while it waits, and can be cancelled

#### Scenario: Desktop application
- **WHEN** a user presses "A whole folder" in the window of the desktop application
- **THEN** the dialog of the system opens, and afterwards the import reads the folder without any question of the browser

#### Scenario: Browser without access to folders
- **WHEN** a user presses "A whole folder" over HTTP or in a browser that does not let pages read folders
- **THEN** the dialog says that the browser reads the folder, that it will ask whether to upload the files, and that nothing is imported before the user says so

#### Scenario: Dropped on the library
- **WHEN** a user drops a folder on the library
- **THEN** the import opens and shows how far it is, and then the folders

#### Scenario: Changed their mind
- **WHEN** a user presses "Cancel" while a folder is read
- **THEN** the reading ends and nothing is imported

### Requirement: Folders are remembered
The system SHALL store the folders of an imported file, starting with the chosen one. They SHALL only be visible to the account that imported the file.

#### Scenario: Same file in two folders
- **WHEN** the same file is in "Export" and in "Delivery"
- **THEN** it is stored once and has both folders

#### Scenario: Imported before
- **WHEN** a photo without a folder is imported again as part of a folder
- **THEN** it is recognised as a duplicate and gets the folder

### Requirement: Exports are no originals
A file whose folders all have a name for finished photos, such as "Export" or "Delivery", SHALL be marked as an export wherever photos are listed. RAW files SHALL always count as originals. An export SHALL NOT be paired with a RAW file.

#### Scenario: Shooting with its own structure
- **WHEN** a user imports "Original/IMG_1.CR3" and "Export/IMG_1.jpg" into a project
- **THEN** both are shown on their own, and the JPEG is marked as an export

#### Scenario: Same names in two months
- **WHEN** "05/IMG_1.CR3" and "06/IMG_1.jpg" are imported into a project
- **THEN** they are not paired

#### Scenario: Folders by type
- **WHEN** "05/RAW/IMG_1.CR3" and "05/JPEG/IMG_1.jpg" are imported into a project
- **THEN** they are a pair

### Requirement: Videos
The system SHALL import videos, keep them unchanged, show a picture of them among the photos and play them in the library and in projects. Videos SHALL NOT be turned or edited, and SHALL be exported as they are.

#### Scenario: Watch a video
- **WHEN** a user opens a video
- **THEN** it can be played from any position without loading all of it first

#### Scenario: Unknown format
- **WHEN** the browser cannot play a video
- **THEN** the video is offered as a download

#### Scenario: Too large
- **WHEN** a file is larger than the server allows
- **THEN** it is refused with the limit before it is sent

### Requirement: Import in the background
The import SHALL go on while the user looks at photos or opens another page, and SHALL show its progress there. Photos SHALL appear in the project while others are still being uploaded.

#### Scenario: Look at photos meanwhile
- **WHEN** a user imports a hundred photos into a project and opens the library
- **THEN** the import goes on and its progress is shown

#### Scenario: Uploaded but not ready
- **WHEN** all photos are uploaded and the server still prepares 600 of them
- **THEN** every page says how many are left, also after it is loaded again, and says when all are ready

#### Scenario: Photos that are in the project already
- **WHEN** a user imports 3 photos that the project has
- **THEN** the project never shows a photo twice, and Arciva says that 3 photos were already here instead of that they were imported

#### Scenario: Two copies of a new file
- **WHEN** a user imports a new file and a copy of it together
- **THEN** Arciva says that 1 photo was imported and 1 more was already in the library

#### Scenario: Nothing to import
- **WHEN** a user chooses files for the library and none of them is a photo
- **THEN** the library says so

#### Scenario: Leave the app
- **WHEN** a user closes the page while photos are being uploaded
- **THEN** the browser asks before leaving

#### Scenario: Keep importing in the desktop window
- **WHEN** a user closes the window on Windows or Linux while it still has photos to upload, including while paused
- **THEN** the window SHALL ask before closing, with keeping it open selected by default
- **AND** dismissing the question leaves the same queue running or paused as before

#### Scenario: Only processing remains
- **WHEN** a user closes the desktop window after all photos have arrived
- **THEN** processing on the server alone does not cause a question

### Requirement: Import queue
While photos are uploaded, the header SHALL show how many are left. The user SHALL be able to open the queue, which shows how much is uploaded, how many photos the server still prepares, what is being sent, what comes next, each folder with its progress, and every photo that failed with its reason. The import SHALL be possible to pause, continue and stop. A library or project without photos SHALL show the progress of its import instead of saying that it is empty.

#### Scenario: Large import into an empty library
- **WHEN** a user starts the import of 9,000 photos and none of them is ready
- **THEN** the page says that 9,000 photos are being imported and how many are uploaded, until the first photos appear

#### Scenario: See what waits
- **WHEN** a user opens the queue while 8,900 of 9,000 photos wait
- **THEN** it names this number and shows the progress of each folder

#### Scenario: More rows than fit at first
- **WHEN** an import has 201 folders and more than 100 failed uploads
- **THEN** the queue lets the user reach each folder with its progress and each failed file with its relative path and reason

#### Scenario: The last upload ends with failures
- **WHEN** the upload ends and one or more files have failed
- **THEN** the queue shows how many arrived, how many failed and "Try again", and never says that all arrived
- **AND** trying again sends only the failed files and keeps the result visible while the queue is open

#### Scenario: Pause
- **WHEN** a user pauses the import
- **THEN** the photos on their way still arrive, no other is sent until the user goes on, and the header says that the import is paused
- **AND** the screen of the device may turn off again

#### Scenario: Queue is open when the first photos arrive
- **WHEN** a user opens the queue from an empty library and the first photos appear
- **THEN** the queue stays open until the user closes it

#### Scenario: Stop
- **WHEN** a user stops the import
- **THEN** the photos that wait are left out, and those that arrived stay

#### Scenario: Hide the queue
- **WHEN** the import is running or paused
- **THEN** the queue explains that closing it leaves the import unchanged and offers "Hide queue" separately from "Stop import"
- **AND** hiding it, pressing Escape or using the close button preserves the running or paused state

### Requirement: Space for more photos
The settings SHALL show how much of the disk with the photos is used and free, and keep this current while they are open. They SHALL estimate how many more photos fit from the latest photos of the account with their previews, and SHALL NOT give a number if there are none. They SHALL warn when the disk is almost full.

#### Scenario: Before an import
- **WHEN** a user with photos opens the settings
- **THEN** they show the used and the free space, and about how many more photos fit

#### Scenario: No photos yet
- **WHEN** an account without photos opens the settings
- **THEN** they show the used and the free space without a number of photos

#### Scenario: Another account
- **WHEN** two accounts have photos of different sizes
- **THEN** the estimate of each rests only on its own photos

### Requirement: Failed uploads
A photo that cannot be uploaded SHALL NOT stop the others. It SHALL be named with the reason and offered for another try.

#### Scenario: Connection breaks
- **WHEN** the connection breaks for two of ten photos
- **THEN** eight are imported, and one tap uploads the other two

#### Scenario: Server does not answer
- **WHEN** the server is started again while thousands of photos wait
- **THEN** the import says so, waits, and goes on by itself, and no photo counts as failed

#### Scenario: Server takes no more photos
- **WHEN** the disk or the account is full, or the login has ended during an import
- **THEN** the import pauses with the reason, instead of failing for each photo

#### Scenario: Space for some of the photos
- **WHEN** 60 MB are left for an account that imports a video of 2 GB and many photos of 5 MB
- **THEN** the photos that fit arrive, and the import pauses only after that

#### Scenario: Somebody else logs in
- **WHEN** the login of a user ends during an import, and another user logs in on the same page
- **THEN** no photo of the first user is sent to the second account, and its queue is not shown there

#### Scenario: Queue of the server starts again
- **WHEN** Redis is started again and answers after a few seconds while photos arrive
- **THEN** the photos are processed, and none counts as failed

#### Scenario: Large file
- **WHEN** the connection breaks or the server restarts after most of a file arrived, and the upload is tried again
- **THEN** only the rest is sent

#### Scenario: Damaged on the way
- **WHEN** a file does not have the checksum that the device announced
- **THEN** it is refused, and can be sent again

#### Scenario: Upload never finished
- **WHEN** the upload of a photo broke off more than a day ago
- **THEN** it no longer takes a place in the project

#### Scenario: Page closed during an import
- **WHEN** a user closes the page while announced photos have not arrived, or nobody has sent such a photo for ten minutes
- **THEN** its place in the project says "Not uploaded" and what to do, instead of "Processing", and does not count as on its way
- **AND** the place can be moved to the trash
- **AND** the number of photos of the project leaves it out, on its card, in the lists, in the project and at its dates; above the photos, the project also says how many are not uploaded

#### Scenario: The same file fills its place
- **WHEN** a file is imported whose place says "Not uploaded"
- **THEN** it fills this place in all projects that have it, and no second photo is added
- **AND** without a checksum, only a file with the same name, size and folder does so
- **AND** a photo that another page or device still sends is not taken over

#### Scenario: Restore a place whose photo is here meanwhile
- **WHEN** a user restores a place "Not uploaded" from the trash, and its file was imported again meanwhile
- **THEN** no empty place stands beside the photo: the photo is in the projects of the place, and has its marks
- **AND** without a checksum the place comes back, as nobody can tell whether it is the same file

#### Scenario: Place beside the photo
- **WHEN** a file is imported again that the library has, and an empty place still waits for it
- **THEN** the place is merged into the photo

#### Scenario: Imported again after a break
- **WHEN** a photo is imported again whose first upload did not finish
- **THEN** it is stored and processed like a new one

#### Scenario: Several photos at the same time
- **WHEN** two photos are processed at the same time, with SQLite as the database
- **THEN** none of them waits for the other while it keeps the database from writing, and both are ready

#### Scenario: Database reports an error
- **WHEN** the database refuses to store a photo that is processed
- **THEN** the photo is marked as an error, and does not stay in preparation

#### Scenario: Photo cannot be processed
- **WHEN** a photo in a project could not be processed, or its file is missing
- **THEN** the grid and the film strip mark it as an error, and show a placeholder if there is no picture of it

#### Scenario: Processing does not end
- **WHEN** processing a photo reaches its time limit, or fails because of the database
- **THEN** the photo is marked as an error within half an hour and can be tried again, instead of staying in work

#### Scenario: Damaged file
- **WHEN** the upload of a damaged file ends
- **THEN** a message above the page names the file and says that it is damaged, instead of "All photos are ready"
- **AND** it takes its own room, covers nothing, and stays until the user closes it, also after a reload
- **AND** the overview and the library name all such files, a project only its own, and other pages none
- **AND** the library, the grid and the large view say that the photo could not be read

#### Scenario: Reason of a damaged file
- **WHEN** a file is empty, is a text or document, holds the notes of macOS, or has more pixels than the server accepts
- **THEN** the message, the info of the photo and the large view say exactly this
- **AND** a file is only called damaged if it is: one with too many pixels, the notes of macOS and a text "cannot be shown"
- **AND** the message only warns of erasing the memory card if one of the files could still be right there

#### Scenario: Try again
- **WHEN** a user presses "Try again" for a photo that could not be read
- **THEN** the server reads the file once more, and the photo appears if that works now

#### Scenario: File ends too early
- **WHEN** a JPEG is imported of which only the first half arrived on the memory card
- **THEN** the import names it as damaged, and the grid marks it as incomplete

#### Scenario: Picture is gone
- **WHEN** the small picture of a photo cannot be loaded
- **THEN** the placeholder takes its place, and it is not asked for again until it changes

### Requirement: Progress covers nothing
While photos are uploaded or prepared, the header of the page SHALL show how far the import is, and details SHALL only open on request, from there. Closing them MUST NOT change the import, and they SHALL say so. What the user has to act on, such as photos that failed or a server that takes no more, SHALL also be shown above the page, which makes room for it. The remaining time SHALL be shown once the pace is known.

#### Scenario: Work while photos are prepared
- **WHEN** a user opens a page while 363 photos are prepared
- **THEN** its header says that 363 are left, and no message lies above the page

#### Scenario: Close the details
- **WHEN** a user opens the details of a running import and presses Escape or beside them
- **THEN** they close, the import goes on, and the header still shows how many photos are left

#### Scenario: Open another page
- **WHEN** a user opens another page or a photo while the details are open
- **THEN** they are closed there

#### Scenario: Photos failed
- **WHEN** two of ten photos could not be imported
- **THEN** a message above the page names them, and the header still says so after the message is closed

#### Scenario: How long
- **WHEN** 10 of 500 photos were prepared in 20 seconds
- **THEN** the details say that about 17 minutes are left

#### Scenario: Another window uploads
- **WHEN** a second window or device is open while the first one still uploads
- **THEN** the second one says so, and not that everything is uploaded

### Requirement: Single tasks go first
A photo that a user has made from others, or processes again, SHALL be processed before imported photos that wait.

#### Scenario: HDR during an import
- **WHEN** 300 imported photos wait and the user makes an HDR photo
- **THEN** it is the next photo that is processed

### Requirement: Imported photos are processed at once
The processing of an uploaded photo SHALL begin within 0.2 seconds if the worker is idle.

#### Scenario: Single photo
- **WHEN** one photo is uploaded while nothing else is processed
- **THEN** its processing begins within 0.2 seconds

### Requirement: Look at an event while it is imported
Photos of a large import SHALL be shown before slower work is done. The JPEG files SHALL be uploaded before the RAW files. A RAW photo SHALL be shown with the picture that the camera stored in it, if that is large enough, and SHALL be developed when no import waits. The analysis by an AI SHALL give way to imports and requests.

#### Scenario: RAW and JPEG of an event
- **WHEN** a user imports the RAW and JPEG files of an event into a project
- **THEN** every shot is shown as soon as one of its files is processed, and can be rated and edited while the import goes on

#### Scenario: Photos that are still waiting
- **WHEN** some photos of a project have no picture yet
- **THEN** they follow after the photos that can be looked at

#### Scenario: Stacked pair
- **WHEN** the RAW file of a stacked pair still waits
- **THEN** its JPEG is shown, and stays open when the RAW file takes its place

#### Scenario: Rated before the RAW file arrived
- **WHEN** a user rates a JPEG and its RAW file is imported afterwards
- **THEN** the RAW file has the same rating

#### Scenario: Server stops meanwhile
- **WHEN** the worker stops while RAW photos wait to be developed
- **THEN** they are developed after its next start

### Requirement: Photos do not wait in vain
A photo that waits for its processing SHALL be processed once a worker runs, however long that takes. While photos of a project wait and no worker runs, the project SHALL say so.

#### Scenario: Worker is not running
- **WHEN** a user opens a project with waiting photos while no worker runs
- **THEN** the project says that photos are not being processed

#### Scenario: Worker starts days later
- **WHEN** photos were imported and the worker starts two days later
- **THEN** all of them are processed without another import

### Requirement: Maintenance keeps nobody waiting
Jobs that go through all photos of the library SHALL save what they did in small steps, so that others can write in between.

#### Scenario: Dates of an earlier version
- **WHEN** the worker corrects the dates of 50,000 photos after an update
- **THEN** ratings and imports are saved meanwhile, and none of them fails

### Requirement: No processing with a wrong image module
The API and the worker SHALL NOT start with a native image module that was built from other sources than the checkout they run from. Waiting photos SHALL stay in the queue instead of failing.

#### Scenario: Module was not built again
- **WHEN** the sources of the native module changed and the worker starts with the old module
- **THEN** it stops with a message that says how to build the module, and no photo is marked as failed

### Requirement: Send only what is missing
A device SHALL be able to ask with the SHA-256 checksums of its files which of them the account already has. The answer SHALL tell new, present, trashed and deleted files apart. A file whose upload broke off, or whose original is lost, SHALL count as new. Nothing SHALL be told about the files of other accounts, also not by the checksum of a new photo.

#### Scenario: Two copies of a file at the same moment
- **WHEN** two copies of a file that the library has arrive at the same moment
- **THEN** both uploads end without an error, and the project has the photo once
- **AND** the card of the project counts it once

#### Scenario: The same files again
- **WHEN** a device asks for the files of an event that were imported from another device
- **THEN** all of them are present, with the photo each one belongs to

#### Scenario: Import in the browser
- **WHEN** a user imports a photo again over HTTPS that the account already has
- **THEN** its bytes are not sent, and it gets the project and the folder of the new import

#### Scenario: Copy with other metadata
- **WHEN** a file was merged into a photo with the same pixels
- **THEN** it is present, too

#### Scenario: File of another account
- **WHEN** only another account has a file
- **THEN** it is new

### Requirement: Files cannot harm the server
Photos and videos that native libraries have to decode SHALL be read in processes of their own, which know no secrets, reach no other photo, and cannot open files or connections where the system allows such limits. The program that reads and writes metadata SHALL only get the files it is asked about on Linux and in the desktop application for Windows, and the log SHALL say if the system does not allow this limit. None of these processes SHALL get photos of two accounts. A photo with more pixels than the server allows, or whose pixels need more than 1 GB, SHALL be refused before it needs memory for them. Color profiles above 16 MB SHALL be left out.

#### Scenario: Prepared file
- **WHEN** a file makes the library that reads it crash or hang
- **THEN** only the reading of this photo fails, and the import of the others goes on

#### Scenario: Process that was taken over
- **WHEN** code from a prepared photo runs in the process that reads it
- **THEN** it finds no other photo, and none of another account comes later

#### Scenario: Photo without pixels
- **WHEN** a file says that its photo has a width or height of 0
- **THEN** the photo cannot be shown, and the import of the others goes on

#### Scenario: Small file with a huge picture
- **WHEN** a file of a few kilobytes says that it has 400 megapixels
- **THEN** it is marked as an error, and the server keeps its memory

### Requirement: Limited space
An upload SHALL be refused when the disk is almost full, or when the account has used up the space that the operator allows. It SHALL NOT be possible to send large requests without a login.

#### Scenario: Space used up
- **WHEN** an account has reached its limit and imports another photo
- **THEN** the photo is refused with a message that says so, and other accounts can go on

#### Scenario: Several files at the same time
- **WHEN** several uploads run at the same time and send more than they announced
- **THEN** together they do not take more space than the account has

#### Scenario: Not logged in
- **WHEN** somebody without a login sends a large request
- **THEN** it is refused before it is read
