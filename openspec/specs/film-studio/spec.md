# film-studio Specification

## Purpose
Turning scans of analog film into finished photos: inverting, cropping, printing and the data a scan does not have.

## Requirements

### Requirement: A mode of its own
A project SHALL have a film studio that a user opens and leaves with one step, with a key, and on phones from the menu. While it is open, its tools SHALL be beside those of the photo, and a bar SHALL say how many of the shown photos are developed. Outside of it, projects MUST look as they do without film, except that developed scans stay developed and "Film data" is in the menus. Each project SHALL remember on the device whether the studio was open.

#### Scenario: Open the studio
- **WHEN** a user presses N or "Film studio" in a project
- **THEN** the tab "Film" is open beside the photo, and "0 of 36 developed" is above the photos

#### Scenario: Leave it
- **WHEN** the user leaves the studio
- **THEN** the tab and the bar are gone, and the developed photos stay as they are

### Requirement: Develop a scan
A user SHALL be able to turn scans of color negatives, black and white negatives and positives into photos, one, several or all that are not developed. The kind SHALL be found out, unless the user chooses it. Film base, black and white, brightness and color cast SHALL be found for each scan. All of it SHALL be part of the edits: it can be undone, the original stays, and other edits build on the developed photo. A scan without a preview MUST be named in a message instead of being skipped silently. Videos SHALL be left out.

#### Scenario: Color negative with an orange base
- **WHEN** a user develops the scan of a color negative
- **THEN** the photo is a positive without the orange cast

#### Scenario: A whole roll
- **WHEN** a user chooses "Develop all" with 36 scans
- **THEN** the progress is shown, each scan gets its own values, and one step undoes all of it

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

### Requirement: Development profiles
Users SHALL be able to choose how a photo is printed, from pictures of the open photo with each profile. Color film and black and white film SHALL have profiles of their own. The sliders SHALL stay when the profile changes. The values of a profile SHALL be stored with the photo, so that a later version of Arciva does not change it.

#### Scenario: Compare profiles
- **WHEN** a user opens the profiles of a photo
- **THEN** each is shown with this photo

### Requirement: Adjust the development
Users SHALL be able to change brightness, contrast, black and white, and for color film temperature, tint and saturation, on the scale of the film and before all other edits. They SHALL be able to pick the place of the scan that becomes black or white. While they do, the whole scan SHALL be visible, as the film base lies outside of the crop. Changes for several photos SHALL only transfer what was changed. The development of one photo SHALL be usable for others of the same kind.

#### Scenario: Pick the film base
- **WHEN** a user chooses "Pick black" and the clear edge of the film
- **THEN** this value becomes black, and the photo is cropped as before

#### Scenario: One value for several scans
- **WHEN** a user raises the contrast of three selected scans
- **THEN** each keeps its own film base

### Requirement: Compare with the scan
While the studio is open, comparing SHALL show the scan as it is instead of the developed photo without other edits.

#### Scenario: Hold the button
- **WHEN** a user holds the compare button in the studio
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
