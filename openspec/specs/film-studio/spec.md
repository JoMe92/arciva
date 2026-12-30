# film-studio Specification

## Purpose
Turning scans of analog film into finished photos: inverting, cropping, printing and the data a scan does not have.

## Requirements

### Requirement: Tools that can be hidden
Users SHALL be able to show and hide the tools for film with one switch, "Analog photography", in the menu of a project on phones and computers, and in the settings. It SHALL be stored with the account, so that it counts for all projects and devices, and MUST NOT change other accounts. It SHALL be off for new accounts, and on for accounts that developed scans or entered film data before the switch existed. While it is off, tools, menus and keys for film MUST NOT be offered, except for what a photo already has: a developed photo keeps its development, which can still be changed and removed, and film data can still be read and changed.

#### Scenario: Only digital photos
- **WHEN** a user with a new account opens and edits photos
- **THEN** nothing about film is in the tools, menus and list of keys

#### Scenario: Switch it on
- **WHEN** a user chooses "Analog photography" in the menu ⋮
- **THEN** "Film development" is under "Edit", in the part "Develop", in all projects and on all devices of the account

#### Scenario: Developed photo without the tools
- **WHEN** the switch is off and a user opens a developed photo
- **THEN** it looks as before, and "Film development" is offered for this photo

#### Scenario: Older server
- **WHEN** the application talks to a server that does not know the switch
- **THEN** the tools are offered, and the switch is not

### Requirement: One tool beside the others
Developing SHALL be a tool in the list of all other tools and MUST NOT be a mode: digital and analog photos of one project SHALL be edited in the same place. It SHALL be in the first part, "Develop", and MUST NOT be among the tools for light, whose white and black are those of the finished photo. For a photo that is not developed it SHALL be one closed line, unless the user opened it. A developed scan SHALL show, from top to bottom: the kind of film, films as pictures, the print styles behind one more line that names the chosen one, "Pick black" and "Pick white" with the room in the shadows and highlights, and the buttons to develop again and to use the development for the whole roll. The key N SHALL open the tool, whichever part is shown.

#### Scenario: Mixed project
- **WHEN** a user goes from a developed scan to a digital photo
- **THEN** the part "Develop" stays, asks whether the photo is a scan, and has the development as one closed line

#### Scenario: Scan while the tools for film are hidden
- **WHEN** a user opens the part "Develop" for a photo that is no RAW file, and "Analog photography" is off
- **THEN** the part asks whether this is a scan of film, names the switch, and has a button that turns it on and shows the development open

#### Scenario: Key
- **WHEN** a user presses N on an open photo
- **THEN** the tool is open and visible

#### Scenario: Black and white of the film
- **WHEN** a user opens a developed scan
- **THEN** "Pick black" and "Pick white" are there without opening anything, and brightness, contrast and colors are only in the parts "Light" and "Color"

### Requirement: Develop a scan
A user SHALL be able to turn scans of color negatives, black and white negatives and positives into photos, one, several or all that are not developed. The kind SHALL be found out, unless the user chooses it. Film base, black and white, brightness and color cast SHALL be found for each scan. All of it SHALL be part of the edits: it can be undone, the original stays, and other edits build on the developed photo. A scan without a preview MUST be named in a message instead of being skipped silently. Videos SHALL be left out.

#### Scenario: Color negative with an orange base
- **WHEN** a user develops the scan of a color negative
- **THEN** the photo is a positive without the orange cast

#### Scenario: A whole roll
- **WHEN** a user selects 36 scans and chooses "Develop film scans"
- **THEN** the progress is shown, each scan gets its own values, and one step undoes all of it

#### Scenario: Analysis fails for some or all scans
- **WHEN** an analysis request fails or the answer omits a scan
- **THEN** an alert says how many scans could not be analysed and stays until the user acts or dismisses it
- **AND** "Try again" analyses only those scans with the same film kind and the same choice of developing or cropping
- **AND** if any scans changed, the alert says how many and also offers "Undo" for those changes

#### Scenario: Selected photos are developed already
- **WHEN** some of the selected photos are developed
- **THEN** they stay as they are, and only the others are developed

#### Scenario: Wrong guess
- **WHEN** a user chooses another kind for a developed scan
- **THEN** it is developed again as this kind, and contrast, saturation and a suitable profile stay

#### Scenario: Reset
- **WHEN** a user resets all edits of a developed photo
- **THEN** it stays a positive

### Requirement: The same photo everywhere
The preview, the magnified photo and the export SHALL agree on the development. Exports of negatives SHALL use all bits of the scan. The color profile of the scanner MUST NOT be applied to a negative, because its colors are not those of the photo.

#### Scenario: Scan with 16 bits
- **WHEN** a dense negative with 16 bits per channel is exported
- **THEN** tones that are one step with 8 bits are still told apart

#### Scenario: Small pictures of a project
- **WHEN** a project with developed scans is opened
- **THEN** grid and filmstrip show the photos, cropped to the picture, and never a negative in between

#### Scenario: Other edits in the grid
- **WHEN** a developed scan is also brightened or a slider of its development moves
- **THEN** its picture in the grid follows, like that of any other photo

### Requirement: Find the picture in the scan
Developing SHALL crop a scan to the picture, without holder, light around the film, perforation and film base, and straighten it by up to 6 degrees. A crop of the user MUST NOT be replaced, unless the user asks for it. A scan without a border SHALL stay whole.

#### Scenario: Tilted strip
- **WHEN** a strip lies 2 degrees askew in a dark holder
- **THEN** the photo is straight and shows nothing of holder, holes and film base

#### Scenario: Own crop
- **WHEN** a cropped scan is developed
- **THEN** the crop stays

#### Scenario: Ask for it
- **WHEN** a user presses "Auto" of the crop tool on a developed scan
- **THEN** the photo is cropped to the picture and straightened, also in place of an own crop, or a message says that the crop fits already or that no edge was found

### Requirement: Development profiles
Users SHALL be able to choose which film a photo looks like, or how it is printed, from pictures of the open photo with each profile. Films SHALL come first, with names that say the kind of film and MUST NOT name a product, and print styles SHALL be told apart from them. Negatives in color, positives, and black and white film SHALL have films of their own. It SHALL say that they are approximations and not made by the makers of the films. The sliders SHALL stay when the profile changes. The values of a profile SHALL be stored with the photo, so that a later version of Arciva does not change it.

#### Scenario: Kind of film
- **WHEN** a user develops a color negative and chooses "Warm 200"
- **THEN** the photo gets warm colors, and films in black and white are not offered

#### Scenario: Compare profiles
- **WHEN** a user opens the profiles of a photo
- **THEN** each is shown with this photo

### Requirement: Adjust the development
Users SHALL be able to pick the place of the scan that becomes black or white, and to leave more or less room in the shadows and highlights, on the scale of the film and before all other edits. Brightness, contrast, temperature and saturation SHALL be offered only once, in the parts "Light" and "Color". A photo that has such values from an earlier version SHALL look as before. It SHALL say so for contrast and saturation, and SHALL be able to remove them. Developing again finds brightness and color cast anew. While they do, the whole scan SHALL be visible, as the film base lies outside of the crop. Changes for several photos SHALL only transfer what was changed. The development of one photo SHALL be usable for others of the same kind.

#### Scenario: Pick the film base
- **WHEN** a user chooses "Pick black" and the clear edge of the film
- **THEN** this value becomes black, and the photo is cropped as before

#### Scenario: One value for several scans
- **WHEN** a user changes the room in the highlights of three selected scans
- **THEN** each keeps its own film base

#### Scenario: Contrast from an earlier version
- **WHEN** a user opens a photo that got contrast in the film tool of an earlier version
- **THEN** the photo looks as before, and "Remove contrast and saturation" takes this contrast away as one step to undo

### Requirement: Compare with the scan
Comparing SHALL show a developed photo as the scan it was made from, like any photo without its edits.

#### Scenario: Hold the button
- **WHEN** a user holds the compare button on a developed photo
- **THEN** the negative is shown with the same crop

### Requirement: Film data
Users SHALL be able to enter for one or many photos what a scan does not know: film, format, exposure index, camera, lens, aperture, exposure time, roll, frame, development, lab and scanner. Frames SHALL be numbered on request in the order of the photos. For several photos, empty fields SHALL stay as they are. What was entered before SHALL be offered. Every change SHALL be undoable. The data belongs to the photo in all projects, replaces camera and lens of the file in details, filters and search, and MUST NOT be visible to other accounts or change the original.

#### Scenario: A roll
- **WHEN** a user selects 36 scans, enters film and camera, and numbers the frames beginning with 1
- **THEN** all have film and camera, and the numbers 1 to 36 in the order shown

#### Scenario: Search
- **WHEN** a user searches the library for the name of a film
- **THEN** the photos with this film are found

#### Scenario: Impossible value
- **WHEN** a user enters "fast" as exposure time
- **THEN** nothing is saved, and the message says what is expected

### Requirement: Film data in exports
Exports SHALL contain camera, lens, exposure index, aperture and exposure time in the EXIF fields for them, and film, format, roll, frame, development, lab and scanner as text in the EXIF comment. The maker of the scanner MUST NOT remain beside the name of the camera.

#### Scenario: Export a scan
- **WHEN** a scan with the camera "Nikon FM2" and the film "Tri-X" is exported
- **THEN** other programs show the Nikon FM2 as its camera and the film in the comment
