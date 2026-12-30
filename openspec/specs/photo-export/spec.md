# photo-export Specification

## Purpose
Exports that match what the user sees in the editor.

## Requirements

### Requirement: Exports contain the edits
An exported photo SHALL contain the edits saved for it in the exported project.

#### Scenario: Edited photo
- **WHEN** a photo with a 1:1 crop and raised exposure is exported
- **THEN** the exported file is square and brighter than the original

#### Scenario: Unedited photo
- **WHEN** a photo without edits is exported at original size
- **THEN** its dimensions equal the original

#### Scenario: Resized export
- **WHEN** a long edge of 1600 px is chosen
- **THEN** the long edge of the finished, cropped photo is 1600 px

#### Scenario: Social media image
- **WHEN** a user creates a social media image from an edited photo
- **THEN** the image shows the edited photo

### Requirement: Valid export files
An exported file SHALL match its file type. A photo that cannot be rendered SHALL fail the job and name the photo.

#### Scenario: RAW without paired JPEG
- **WHEN** a RAW photo without a paired JPEG is exported as JPEG
- **THEN** the archive contains a developed JPEG

#### Scenario: Broken source
- **WHEN** a source file is damaged
- **THEN** the job fails and its message contains the file name

### Requirement: Edits are stored completely
Saving edits SHALL keep every adjustment the editor offers, including flips.

#### Scenario: Flip
- **WHEN** a user flips a photo and reloads the project
- **THEN** the photo is still flipped

### Requirement: Exports keep capture data
An exported photo SHALL contain the capture time, camera, lens and exposure values, and the copyright, title, description and keywords of its original.

#### Scenario: Edited photo
- **WHEN** a rotated photo with capture time and copyright is exported as JPEG
- **THEN** the file contains both, and is shown upright

### Requirement: Location only on request
An exported photo SHALL contain the place where it was taken only if the user chose this for the export. A place that the user chose for the photo SHALL replace the one in the file.

#### Scenario: Default
- **WHEN** a photo with GPS data is exported without further choices
- **THEN** the file contains no GPS data

#### Scenario: Copied file
- **WHEN** an unedited TIFF with GPS data is exported as TIFF without choosing the location
- **THEN** the file contains no GPS data

#### Scenario: Chosen
- **WHEN** a user chooses "Include location"
- **THEN** the file contains the GPS data of the original

### Requirement: One photo is delivered as an image
An export of one photo without a contact sheet SHALL be delivered as the image file. On touch devices that can share files, up to ten photos without a contact sheet SHALL be delivered as image files too. Every other export SHALL be delivered as a ZIP archive.

#### Scenario: One photo
- **WHEN** one photo is exported as JPEG without a contact sheet
- **THEN** the download is a JPEG file with the media type of a JPEG

#### Scenario: One photo with contact sheet
- **WHEN** one photo is exported with a contact sheet
- **THEN** the download is a ZIP archive with both files

#### Scenario: Three photos on a phone
- **WHEN** three photos are exported on a phone whose browser can share files
- **THEN** the share sheet gets three images

### Requirement: Share an exported photo
After an export as image files, the dialog SHALL offer the share sheet of the device if the device can share these files. On touch devices, nothing SHALL be downloaded until the user chooses the download.

#### Scenario: Phone
- **WHEN** one JPEG has been exported on a phone whose browser can share files
- **THEN** the dialog offers "Share or save to photos" and has not downloaded the file yet

#### Scenario: Desktop
- **WHEN** one JPEG has been exported on a computer with a mouse
- **THEN** the file is downloaded at once

#### Scenario: Not supported
- **WHEN** the browser cannot share the file
- **THEN** the file is downloaded at once and only the download is offered

### Requirement: Sharing a draft or social media image
When sharing an exported draft, a social media image or a series fails, the dialog SHALL keep the finished files for the current settings and show the failure. It SHALL offer a retry and an explicit download. Cancelling the share sheet SHALL leave the dialog open without an error or download.

#### Scenario: The device refuses a file
- **WHEN** the user chooses "Share or save" and the device refuses the share
- **THEN** nothing is downloaded and "Try again" shares the same files without creating them again
- **AND** "Download" saves those files only when chosen

#### Scenario: Changed settings
- **WHEN** the user changes the format after a failed share
- **THEN** the old files are no longer offered for retry or download

### Requirement: Download feedback in the phone app
The app SHALL announce a saved file only after the device confirms the save. For a download over mobile data it SHALL announce the start only after permission and the request to the device. A failure SHALL remain visible and accessible until dismissed or retried, with a way to try again when possible.

#### Scenario: The phone cannot save a file
- **WHEN** saving an exported image fails and the user chooses "Try again" after closing the export dialog
- **THEN** the app tries to save the same image again and reports success only once the phone confirms it

#### Scenario: The app cannot check the network or get permission
- **WHEN** the user retries a download that could not start
- **THEN** the app checks whether it may use mobile data for that file again before starting the download

#### Scenario: Cancel the mobile data question
- **WHEN** the user declines to use mobile data
- **THEN** no download starts and the app announces neither success nor failure

### Requirement: Fast exports
Exported photos SHALL be encoded by native code, with the color profile of the original and full color resolution. Transparency SHALL be kept in PNG, TIFF and AVIF and shown in white in JPEG.

#### Scenario: Large PNG
- **WHEN** a 24 MP photo is exported as PNG on a Raspberry Pi 5
- **THEN** the file is written in less than 2 seconds

#### Scenario: Transparent photo as JPEG
- **WHEN** a transparent PNG is exported as JPEG
- **THEN** the transparent areas are white

### Requirement: AVIF
Photos SHALL be exportable as AVIF, with the quality that the user chooses, and with their metadata and colour profile like in other formats. The place SHALL be left out in the same way.

#### Scenario: Smaller than JPEG
- **WHEN** the same photo is exported as JPEG and as AVIF with the same quality
- **THEN** the AVIF file is smaller

### Requirement: Export by purpose
The server export SHALL offer the purposes "To share" (JPEG, long edge 2048 px), "Full size" (JPEG) and "To edit further" (TIFF), and the presets of the user. It SHALL start with the choice of the last server export. All single settings SHALL be available in a section that is closed at first.

#### Scenario: Small phone
- **WHEN** a user opens the export on a phone with 360×640
- **THEN** all purposes and the export button are visible without scrolling

#### Scenario: Next export
- **WHEN** a user has exported "To share" and opens the export again
- **THEN** "To share" is chosen

#### Scenario: Location is not remembered
- **WHEN** a user has exported with location and opens the export again
- **THEN** the location is not included

#### Scenario: Single setting
- **WHEN** a user changes the JPEG quality
- **THEN** the export uses it and shows "Own settings" as the choice

#### Scenario: Own preset
- **WHEN** a user saves the settings as a preset
- **THEN** the preset is offered next to the purposes and can be deleted

### Requirement: Export on the phone
When the phone makes the files for a project, the dialog SHALL explain why and offer separate JPEGs with edits, without location. It SHALL show the available size limits, offer only JPEG quality and longest side, and show only purposes and presets whose settings the phone can apply in full. Hidden settings MUST NOT affect validation or be overwritten by a phone export. The dialog SHALL announce changes between phone and server export and remember the last choices separately.

#### Scenario: One photo is only on the phone
- **WHEN** a selection includes a photo only the phone has
- **THEN** the phone exports the whole selection as JPEG, with up to 24 megapixels from originals on the phone or 2048 px from previews
- **AND** a preset for JPEG quality and size is available, while a JPEG preset with a watermark or location is absent

#### Scenario: Connection lost and restored
- **WHEN** the server becomes unreachable while a user is setting up a PNG export with a contact sheet
- **THEN** the open dialog offers the phone's JPEG choices and leaves the server settings intact
- **AND** when the server can export all the photos again, the dialog restores PNG and the contact sheet even if the user changed a phone setting

### Requirement: Download all originals
The application SHALL offer all originals of the library, except those in the trash, as one ZIP archive with a folder for each day the photos were taken. The archive SHALL be written while it is sent, without a copy on the server or in the memory of the browser, and its size SHALL be known from the start. An interrupted download SHALL continue where it stopped, as long as the photos are the same.

#### Scenario: Photo without a project
- **WHEN** a user downloads all originals and one photo is in no project
- **THEN** the archive contains this photo

#### Scenario: Same name twice
- **WHEN** two photos of a day have the same file name
- **THEN** the archive contains both under different names

#### Scenario: Missing original
- **WHEN** the file of an original is missing on the server
- **THEN** the archive contains the others and a list of the missing ones

#### Scenario: Progress
- **WHEN** a user downloads all originals
- **THEN** the browser shows how much of the archive has arrived

#### Scenario: Interrupted download
- **WHEN** the connection breaks after half of the archive and the user continues the download
- **THEN** the server sends only the other half, and the archive is complete and valid

#### Scenario: Photos changed in the meantime
- **WHEN** a photo was imported or deleted before the download continues
- **THEN** the server sends the new archive from its start

### Requirement: Cancelled exports stop
Cancelling an export SHALL stop its work on the server and remove its files.

#### Scenario: Cancel
- **WHEN** a user cancels an export of 100 photos after the third
- **THEN** the server renders no further photos beyond those already begun

### Requirement: Exports survive a restart
An export that ended together with the server SHALL begin again at the next start, but only once.

#### Scenario: Update during an export
- **WHEN** the server is restarted while an export runs
- **THEN** the export begins again and completes

#### Scenario: The export is the reason
- **WHEN** the server ends a second time during the same export
- **THEN** the export fails and says so

### Requirement: Fill the format of a social media image
A user SHALL be able to choose whether the whole photo is shown on a background, or fills the format with its edges cut off. The section that is kept SHALL be movable for each photo, by dragging and with a slider, and the image SHALL NOT be enlarged. The size in pixels SHALL be shown. The export SHALL lead to the social media image as well.

#### Scenario: Landscape photo as 4:5
- **WHEN** a user chooses "Fill" for a landscape photo and drags it to the right
- **THEN** the image has no empty space, and shows more of the left part of the photo

#### Scenario: Series
- **WHEN** a user moves the section of the second of three photos and downloads all
- **THEN** only the second one has the other section

### Requirement: Social media images of several photos
With several photos selected, a user SHALL be able to make an image for each photo in the same format, or one image with up to 9 of them. The interface SHALL NOT call this image a collage, because a collage is a draft that the user arranges. A border of 0 to 15 % SHALL be adjustable. Videos are left out.

#### Scenario: Reduce the selection to one photo
- **WHEN** a user marks three photos in a project, unmarks the third and the second, and chooses Social media image from Export
- **THEN** the export preview, social image preview and finished file all use the first photo and its edits
- **AND** closing the dialog keeps just that photo marked

#### Scenario: Series
- **WHEN** a user makes an image for each of 3 selected photos
- **THEN** 3 files with the same aspect ratio are made, numbered in the order of the photos

#### Scenario: All in one image
- **WHEN** a user puts 5 photos into one image
- **THEN** the photos are complete, in rows that leave them as large as possible, and do not overlap

#### Scenario: One image without gaps
- **WHEN** a user chooses to fill the space
- **THEN** each photo fills its place, and its edges may be cut off

### Requirement: Social media image on phones
On phones at the standard text size, the preview, all formats, the background and the button of the social media image SHALL be visible without scrolling, in portrait and in landscape. If the device can share files, a touch device SHALL offer the share sheet.

#### Scenario: Small phone
- **WHEN** a user opens the social media image on a phone with 360×640
- **THEN** the preview, the formats, the background and "Share or save" are visible

#### Scenario: Turn the phone
- **WHEN** a user chooses a ratio and background on a 390×844 phone and turns it to 844×390
- **THEN** the preview, all five ratios, the background colours and the main action remain visible with the same choices and keyboard focus

#### Scenario: The browser leaves less room than the screen
- **WHEN** one photo is open at 743 × 280 CSS pixels after rotation with browser and system bars visible
- **THEN** the preview, five ratios, background swatches, custom colour and primary action fit without scrolling at the normal text size

#### Scenario: Larger text
- **WHEN** the user doubles the size of the text and the choices no longer fit together
- **THEN** the dialog can scroll to reveal every control, including its main action, without shrinking touch targets
- **AND** the title wraps between words even when room is reserved for the assistant

### Requirement: Corrected dates in exports
Exported photos SHALL carry the corrected capture date.

#### Scenario: Scan with a date
- **WHEN** a photo whose date was set to 12 July 1998 is exported
- **THEN** other programs show 12 July 1998 as its capture date

### Requirement: Texts in exports
Exported photos SHALL carry the title, caption, keywords and copyright that the user wrote, in the tags of XMP, IPTC and EXIF that other programs read. A text the user removed MUST NOT be exported.

#### Scenario: Removed caption
- **WHEN** a photo whose caption was emptied is exported
- **THEN** the exported file has no caption, although the original has one

### Requirement: Export from the library
Photos of the library SHALL be exported like those of a project, whether or not they belong to one. They SHALL have the edits of the project they were added to last, unless the user leaves the edits out.

#### Scenario: Photo without a project
- **WHEN** a user exports a photo of the library that is in no project
- **THEN** the photo is exported as it was taken

#### Scenario: Edited photo
- **WHEN** a photo has edits in the project it was added to last
- **THEN** the dialog says that it is exported with these edits
- **AND** the user can export it as it was taken instead

#### Scenario: Several photos
- **WHEN** several photos of the library are exported as an archive
- **THEN** the name of the archive starts with "library"

#### Scenario: Photo of another user
- **WHEN** a client asks for the export of a photo that belongs to somebody else
- **THEN** the export is refused

#### Scenario: Database of an earlier version
- **WHEN** Arciva starts with a database in which exports need a project
- **THEN** the database is changed and keeps its exports

### Requirement: Exports without waiting
The time of an export SHALL be spent on the photo. The metadata tool SHALL stay open between exports, and the server SHALL report a finished photo or export as soon as it is finished.

#### Scenario: Several photos on a phone
- **WHEN** three photos are exported as single images one after the other
- **THEN** the metadata tool is started at most once

#### Scenario: Finished export
- **WHEN** a client asks for the state of an export and names the number of files it knows
- **THEN** the answer comes when another file is finished or the export has ended, and after 10 seconds at the latest

#### Scenario: Name with a percent sign
- **WHEN** the original has a name like `100%fertig.jpg` or `on%20display.jpg`, which the metadata tool would read as a pattern
- **THEN** the exported photo has its metadata like any other

#### Scenario: Metadata tool fails
- **WHEN** the place cannot be removed from a copied original
- **THEN** the export fails

### Requirement: Exports leave room for others
The server SHALL make at most four exports and galleries at the same time, and two of one account. Others SHALL wait. An account with ten that are not finished SHALL get no more until one of them is. All of them together SHALL NOT render more photos at the same time than the server has memory for. Exports SHALL leave 1 GB free on the disk.

#### Scenario: Many exports of one account
- **WHEN** one account starts five exports and another account starts one
- **THEN** the one of the other account does not wait for all five

#### Scenario: Small export beside a large one
- **WHEN** an export of 1,000 photos runs and another account exports one photo
- **THEN** that photo is rendered between those of the large export

#### Scenario: Full disk
- **WHEN** the disk has less than 1 GB left
- **THEN** the export ends with a message that says so

### Requirement: One unreadable photo does not stop the others
A photo whose file is damaged or missing SHALL be left out of an export, and the result SHALL name it. The export SHALL only fail if no photo is left or the cause is not a single photo. Messages SHALL NOT contain internal details.

#### Scenario: One of three photos is damaged
- **WHEN** a user exports three photos and one is damaged
- **THEN** the other two are delivered, and the dialog says which photo was left out

#### Scenario: Only a damaged photo
- **WHEN** a user exports only a damaged photo
- **THEN** the export fails and says that this photo could not be read

#### Scenario: The disk is full
- **WHEN** the disk of the server is full
- **THEN** the export fails and says so, instead of leaving out photos

### Requirement: Exported files keep their names
Unless the user chooses a pattern, an exported file SHALL have the name of its original with the ending of its new type. Only characters that a common system does not allow SHALL be replaced. Files with the same name SHALL get a number, without regard to upper and lower case.

#### Scenario: Name of a camera
- **WHEN** the photo "IMG_1234.HEIC" is exported as JPEG
- **THEN** the file is called "IMG_1234.jpg"

#### Scenario: Same name twice
- **WHEN** two photos called "IMG_1.jpg" are exported together, as an archive or as single images
- **THEN** the files are called "IMG_1.jpg" and "IMG_1-1.jpg"

### Requirement: File names from a pattern
Users SHALL be able to build file names from the name of the original, a number, the capture date and time, the project and the camera. Numbers SHALL follow the order of the photos, also when a device exports them one by one. A pattern with unknown parts MUST be refused.

#### Scenario: Date and number
- **WHEN** two photos of 17 May 2024 are exported with the pattern "{date}_{number}"
- **THEN** the files are called "2024-05-17_001.jpg" and "2024-05-17_002.jpg"

#### Scenario: Photo without a date
- **WHEN** a photo without a capture date is exported with "{date}"
- **THEN** its name contains "undated"

#### Scenario: Unknown part
- **WHEN** the pattern contains "{place}"
- **THEN** the export is refused, and the message names the possible parts

### Requirement: Watermark
Users SHALL be able to put a text on exported photos, with its place, width, opacity and a light or dark colour. The original and the photos in Arciva MUST NOT change. Characters that cannot be drawn MUST be refused instead of being drawn as boxes.

#### Scenario: Name of the photographer
- **WHEN** a photo is exported with the watermark "© Jörg Müller" at the bottom right
- **THEN** the text is readable there and covers no other part of the photo

#### Scenario: Unchanged PNG
- **WHEN** a PNG without edits is exported as PNG with a watermark
- **THEN** the file has the watermark

### Requirement: Sharpening for the output
Users SHALL be able to sharpen exported photos in three strengths, after they have their final size. Even areas SHALL stay as they are.

#### Scenario: Off
- **WHEN** a user does not choose a strength
- **THEN** the photo is exported with the sharpness of its edits

### Requirement: Largest file size
Users SHALL be able to limit the size of exported JPEG files, including their metadata. The quality SHALL be as high as the limit allows. If a photo does not fit even with a low quality, the export SHALL fail and name the photo.

#### Scenario: Limit of a website
- **WHEN** a photo that would have 1 MB is exported with at most 200 KB
- **THEN** the file has at most 200 KB

### Requirement: Pages for printing
Users SHALL be able to arrange photos of a project on pages, and get them as one PDF with 300 dpi. They SHALL choose the paper, its direction, 1 to 20 photos per page, the margin, the space between the photos, and whether the file name or title is below each photo. The photos SHALL have their edits, and be shown as a whole unless the user chooses to fill the space. The size on paper SHALL be the chosen one. A layout without room for the photos MUST be refused.

#### Scenario: Two photos per page
- **WHEN** a user prints three photos on paper of 10 × 15 cm with two per page
- **THEN** the PDF has two pages of 10 × 15 cm

#### Scenario: Wide photo on upright paper
- **WHEN** a wide photo is printed alone on upright paper, and photos may be turned
- **THEN** it is turned and uses the length of the paper

#### Scenario: Photo with a wide colour space
- **WHEN** a photo with the profile Display P3 is printed
- **THEN** its colours are converted to those of the page

#### Scenario: Photo of another user
- **WHEN** a client asks for pages with a photo that belongs to somebody else
- **THEN** the request is refused
