# photo-adjustments Specification

## Purpose
Feedback while a photo is adjusted, so that it follows the controls without a noticeable delay.

## Requirements

### Requirement: Immediate feedback
While a slider moves, the photo SHALL follow with a smaller render. The full render SHALL replace it when the slider rests or is released. The first picture of a photo with edits SHALL be a smaller render as well, from its thumbnail if that has the same colors, and the full one SHALL follow by itself. If the photo stands there without its edits for longer than 1 s, the interface SHALL say that they are coming.

#### Scenario: Drag a slider
- **WHEN** a user drags a slider of a large photo
- **THEN** the photo is rendered with at most 960 px on the long edge

#### Scenario: Reload with an edited photo
- **WHEN** a user reloads the page while a photo with many edits is open
- **THEN** a small picture with the edits comes first, and the full one replaces it at the same position and size
- **AND** until then, a quiet word says that the edits are coming

#### Scenario: First move
- **WHEN** a user opens the sliders of a photo without edits
- **THEN** the photo is loaded for rendering before the first slider moves

#### Scenario: Release
- **WHEN** the user releases the slider
- **THEN** the photo is shown in full preview size at the same position and size

#### Scenario: Another photo comes while a slider is held
- **WHEN** a user holds a slider, a point, a wheel or a handle on the photo, and a key or a click opens another photo
- **THEN** what was changed until then is saved for the photo it was made on
- **AND** the rest of the drag changes nothing

### Requirement: Priority for the open photo
An open photo that is ready to render SHALL have priority over waiting tiles.
Loading a different source, mask or colour table MUST NOT occupy the renderer.
Ready tiles SHALL still advance while the slider moves.

#### Scenario: Slow patch
- **WHEN** a tile waits for a patch and the user adjusts another photo
- **THEN** the open photo can show the change before the patch arrives

#### Scenario: Slider moves while the renderer is busy
- **WHEN** several positions of a slider are waiting for the same view
- **THEN** only the latest position needs a render and releasing the slider gives the full preview

#### Scenario: Leave a view
- **WHEN** two views need the same file and one closes
- **THEN** the other view still gets the file and leaving both cancels outstanding work

#### Scenario: Return with another account
- **WHEN** another account opens a photo at the same address
- **THEN** the previous account's preview and inputs are not reused

### Requirement: Changes arrive
Edits, ratings, colour labels and picks SHALL be kept on the device until the server has confirmed them, and SHALL be sent again by themselves after an error. They SHALL survive a reload. A change of many photos SHALL be sent in one request. A message SHALL only say that something is done when it is saved.

#### Scenario: Reload at once
- **WHEN** a user corrects 24 photos automatically and reloads the page right after the message
- **THEN** all 24 photos have their correction

#### Scenario: No connection
- **WHEN** the connection is lost while a user edits and rates photos
- **THEN** the photos keep the changes, and the header says how many photos are not saved yet and offers "Try again"
- **AND** the changes are sent when the connection is back, also after the page was closed and opened again

#### Scenario: Error of the server
- **WHEN** the server answers a rating with an error
- **THEN** the stars stay, and the rating is sent again

#### Scenario: Refused for good
- **WHEN** a photo was removed from the project meanwhile
- **THEN** a notice says that its changes could not be saved, and why

#### Scenario: Older answer arrives after the edit
- **WHEN** the page has asked for the open photo again, and the answer from before an edit arrives after that edit was saved
- **THEN** the photo keeps the edit on the screen, the next edit is based on it, and the page asks again

#### Scenario: Changed on another device meanwhile
- **WHEN** an edit that has waited is sent, and the same photo was edited later on another device
- **THEN** the later edit stays, the other one is among the versions of the photo, and a notice says so

#### Scenario: Sent twice
- **WHEN** a device sends such an edit again because the answer got lost
- **THEN** the photo still has one version for it, however long the edit was on its way

#### Scenario: Waited, but nobody else edited
- **WHEN** an edit that has waited is sent, and the server still has what it was based on
- **THEN** it is saved, however long it has waited, and no version is added

#### Scenario: Another account in the same browser
- **WHEN** a user logs out with unsaved changes and another user logs in
- **THEN** the changes are neither shown to nor sent for the other user

### Requirement: Quiet state of saving
The header SHALL show "Saving…" and "Saved" in a fixed place, without moving the controls. On a phone, it SHALL only speak up if something is not saved. Ctrl+S SHALL send waiting changes at once and confirm it. In text fields, Ctrl+Z SHALL undo typing and not change a photo.

#### Scenario: Drag a slider
- **WHEN** a user releases a slider
- **THEN** no control moves, and the header shows "Saved" after the edit has arrived

### Requirement: Edits in the grid
The grid of a project SHALL show every photo with its edits. While a slider moves, all visible photos that will get the change SHALL follow, without waiting for the slider to be released or the edits to be saved.

#### Scenario: One photo
- **WHEN** a user selects a photo in the grid and drags the exposure
- **THEN** its thumbnail becomes brighter while the slider moves

#### Scenario: Ten photos
- **WHEN** ten photos are selected, "Edit all" is on and the user drags the exposure
- **THEN** all ten thumbnails follow, and each keeps its other edits

#### Scenario: "Edit all" is off
- **WHEN** ten photos are selected, "Edit all" is off and the user drags the exposure
- **THEN** only the thumbnail of the open photo changes

#### Scenario: Open the project again
- **WHEN** a user opens a project with edited photos
- **THEN** the thumbnails show the edits, with the crop

#### Scenario: Undo
- **WHEN** the user undoes the change
- **THEN** the thumbnails show the earlier edits again

### Requirement: Edits in the filmstrip
The filmstrip below an open photo SHALL show every photo with its edits, as the grid does. It SHALL follow when a slider is released and not while it moves, so that the open photo does not wait for it. The small pictures in the export dialog of a project SHALL show the edits and the crop as well.

#### Scenario: Release a slider
- **WHEN** a user drags the exposure of the open photo and releases the slider
- **THEN** its picture in the filmstrip becomes brighter, and so do those of all photos that got the change

#### Scenario: RAW photo with a camera profile
- **WHEN** a RAW photo is developed in black and white
- **THEN** its picture in the filmstrip is black and white as well

#### Scenario: Export an edited photo
- **WHEN** a user crops a photo, makes it black and white and opens the export
- **THEN** its small picture in the dialog is black and white and shows only the crop

### Requirement: Say what a change applies to
While several photos are selected, the editing tools SHALL say once how many photos the next change applies to. Sliders, resets, looks and turns in Edit SHALL apply to the open photo. With "Edit all" on, they SHALL also include every selected photo, counting each photo once. Browsing SHALL keep the selection and update the scope of the next edit. A reset of all edits SHALL name the number of photos it applies to, and SHALL say afterwards what it did, with an undo.

#### Scenario: Open a fourth photo
- **WHEN** three photos are selected, "Edit all" is on and the user opens a fourth photo with the arrow key
- **THEN** the switch still names three selected photos, the tools say "Changes apply to 4 photos." and "Reset 4 photos", and a change applies to all four
- **AND** after returning to a selected photo the tools apply to three again and undo still restores all four

#### Scenario: "Edit all" is off
- **WHEN** three photos are selected and "Edit all" is off
- **THEN** the switch "Edit all 3 selected photos" is off, changes apply only to the open photo, and "Reset all" removes only its edits

#### Scenario: Reset several photos
- **WHEN** three photos are selected, one of them is open, "Edit all" is on and the user resets all edits
- **THEN** the button has named three photos, and a message says that the edits of three photos were removed and offers to undo it

### Requirement: Keys after a slider
After a slider is moved with a mouse or finger, the keys SHALL belong to the photos again. A slider reached with Tab SHALL keep the keys that move it. Rating keys SHALL still work, but Delete SHALL NOT remove photos while the slider has focus.

#### Scenario: Rate after the exposure
- **WHEN** a user drags the exposure and then presses 4
- **THEN** the photo has four stars, and the exposure stays

### Requirement: Compare with the original
While a user holds the compare button on an edited photo or the key B, the photo SHALL be shown without its edits but with its crop and geometry. Releasing SHALL show the edits again. Nothing is saved.

#### Scenario: Hold on a phone
- **WHEN** a user holds the compare button of a photo with raised exposure
- **THEN** the photo is shown with its original exposure and marked as "Original" until the finger is lifted

#### Scenario: No edits
- **WHEN** a photo has no edits other than crop and geometry
- **THEN** the button is not shown, except for developed scans (see `film-studio`)

### Requirement: Before and after side by side
Users SHALL be able to show an edited photo without and with its edits on both sides of a line. The line SHALL be movable with mouse, finger and keyboard, and SHALL stay visible while the photo is zoomed. Both sides SHALL have the same crop and geometry. Nothing is saved.

#### Scenario: Move the line
- **WHEN** a user drags the line to the right
- **THEN** more of the photo is shown without its edits, and the photo does not move

#### Scenario: Zoomed photo
- **WHEN** a user zooms in while both sides are shown
- **THEN** the line is still on the screen, and both sides show the same place

#### Scenario: Change a value
- **WHEN** a user moves a slider while both sides are shown
- **THEN** only the edited side changes

### Requirement: Histogram and lost details
Users SHALL be able to show a histogram of the photo as it is on the screen, with the parts that are pure white or black. They SHALL be able to mark these places in the photo, highlights and shadows in different colours. On a wide screen, the histogram SHALL be above the editing tools, with how the photo was taken, and not cover the photo. In a window of at most 900 px in height it SHALL be lower and leave out how the photo was taken. On a phone, the tools SHALL have a switch for it. The choice SHALL be remembered on the device. The marks MUST NOT be part of the photo or of exports.

#### Scenario: Raise the exposure
- **WHEN** a user raises the exposure while the histogram is shown
- **THEN** the curves move to the right and the part of white grows

#### Scenario: One channel is full
- **WHEN** only the red channel of a place has reached its end
- **THEN** the place counts as lost highlights

#### Scenario: Dark but coloured
- **WHEN** a deep blue place has no red and no green
- **THEN** it does not count as lost shadows

### Requirement: Transfer edits
A user SHALL be able to copy the edits of a photo and paste them to all selected photos in one step that can be undone. Crop and geometry of the target photos MUST NOT change, unless the user chooses them. A user SHALL be able to choose which of the copied edits are pasted; all other edits of the target photos then stay as they are. Repairs MUST NOT be transferred. The development of a scan of film is only transferred if the user chooses it.

#### Scenario: Paste to a selection
- **WHEN** a user copies the edits of one photo, selects three others and chooses "Paste edits"
- **THEN** the three photos have the same exposure, color and effects, and keep their own crop

#### Scenario: Only some edits
- **WHEN** a user copies a photo with changed exposure and colour and pastes only the colour
- **THEN** the selected photos have this colour and keep their exposure

#### Scenario: Crop of another shape
- **WHEN** a user pastes the crop of a landscape photo to an upright one
- **THEN** the frame is fitted into the upright photo

#### Scenario: Undo
- **WHEN** the user then undoes the last step
- **THEN** all three photos have their earlier edits again

#### Scenario: Undo in the grid of a phone
- **WHEN** a user has pasted edits in the grid of a phone and opens the menu
- **THEN** "Undo last edit" is offered there

### Requirement: Looks
A user SHALL be able to save the edits of a photo as a named look, apply it to photos of any project and delete it. Looks belong to the user and MUST NOT be visible to others. Crop, geometry with its perspective, and the development of film are not part of a look, and a look contains no other look. Built-in looks SHALL be offered as well, for color, black and white and film, and cannot be deleted.

A look SHALL be a step of its own over the edits of the user, with a strength. Applying it, changing it for another one, making it weaker or taking it away MUST NOT change the values of any other tool, except for the camera profile of a RAW photo and for values that the photo has already. The preview, the enlarged photo, the small pictures and all exports SHALL show the same. If the user has set grain or a vignette, these SHALL count and not those of the look. A look that is saved from a photo SHALL give another photo what this one shows, also if it has a look already. Photos that got a look before it was a step SHALL keep their values and look as before.

#### Scenario: Save
- **WHEN** a user saves the edits of a cropped photo as "Evening"
- **THEN** "Evening" is offered for the photos of all projects of this user, and does not contain the crop

#### Scenario: Same name
- **WHEN** a user saves a look under a name that one of their looks has
- **THEN** that look is replaced, and stays in its group

#### Scenario: Choose the parts
- **WHEN** a user saves a look and unticks the vignette
- **THEN** the look has all other edits of the photo, but no vignette

#### Scenario: Save on top of a look
- **WHEN** a photo has a look and own edits, and the user saves both as a look
- **THEN** the new look contains both as the photo shows them, with the strength of the look: the own values, and the colors of the look after them
- **AND** if the look has sharpness or clarity and there are own edits or less strength, fine details can differ, and the dialog says so

#### Scenario: Name of a built-in look
- **WHEN** a user gives a look a name that a built-in look has in any language
- **THEN** it is refused, because both could not be told apart

#### Scenario: Groups and names
- **WHEN** a look gets another name, another group or other values
- **THEN** photos that have it stay as they are, and a name that another look of the user has is refused

#### Scenario: Apply
- **WHEN** a user taps a look
- **THEN** the photo has this look over its own edits, all sliders stay where they are, and one undo takes the look away

#### Scenario: Values that the photo has already
- **WHEN** a user saves the edits of a photo as a look and taps it on the same photo
- **THEN** the photo does not change: the values move from the sliders into the look at 100 %, edits that are not part of the look stay, and one undo brings the sliders back
- **AND** if the look has only some of the edits, differences that cannot be seen are allowed, because the others now work before the look
- **AND** if the photo had another look when it was saved, only the part that came from the sliders is compared, whatever look the photo has now

#### Scenario: Values that differ
- **WHEN** a photo has other values than the look in one of the parts that the look has
- **THEN** all sliders stay, and the look is added over them

#### Scenario: Edit afterwards
- **WHEN** a photo has a look and the user changes the exposure
- **THEN** the look stays marked and as strong as before

#### Scenario: Take it away
- **WHEN** a photo has own edits and a look, and the user chooses "None" or the reset beside "Looks"
- **THEN** the photo looks as it did with the own edits alone
- **AND** with "Edit all" on, each photo loses only its own look and the layers that came with it, keeps its own layers and recovers its own underlying profile
- **AND** one undo restores the looks of all affected photos

#### Scenario: Look with a camera profile
- **WHEN** a look with a camera profile is applied to a RAW photo
- **THEN** the profile is set in "Develop", and a message says so. Other photos keep what they have
- **AND** it leaves together with the look, and the one before comes back, unless the user chose another one since
- **AND** a look with nothing but a camera profile has no strength. For photos that are no RAW files, it changes nothing and a message says why

#### Scenario: Deleted look
- **WHEN** a photo has a look that was deleted
- **THEN** it does not change, and the look is still shown for it, with "Only in this photo"

#### Scenario: Find a look
- **WHEN** the user chooses the group "Black & White"
- **THEN** the built-in looks and the own ones of this group are shown, and "None" stays the first picture

#### Scenario: Open Looks before the saved looks arrive
- **WHEN** a user opens Looks and the first request for their own looks is still pending
- **THEN** the built-in looks and "None" are available, and "Own" does not claim to be empty
- **AND** without a connection the panel says that the user's looks will load automatically when the connection returns
- **AND** when they arrive, the chosen look stays applied. A failed request offers "Try again" beside the looks

#### Scenario: See before choosing
- **WHEN** the user opens the looks for a photo
- **THEN** each look is shown on this photo with its other edits, and the photo itself does not wait for these pictures
- **AND** after a change of the photo or of its edits, a tile is empty until its new picture is there, and those in sight come first
- **AND** a tile of a RAW photo has the camera profile that the photo has after a tap: its own one, or that of the look

#### Scenario: Changing the preview
- **WHEN** tiles of looks or layer templates scroll into view
- **THEN** only visible tiles need to render, using portable layers and leaving out painted and found masks
- **AND** if the user goes back to a cached edit, a late answer for another edit cannot replace the picture

#### Scenario: Looks in sight
- **WHEN** the looks are open at 1024×768 or on a phone with 390×844 pixels, and one is chosen
- **THEN** at least one whole row of looks with their names and the strength are in sight, and choosing a look moves none of them
- **AND** in a panel too low for that, the strength is at the end of the looks, and a button with its value in the title leads there
- **AND** with text of 200 % on a phone, there are two looks in a row

#### Scenario: Weaker look
- **WHEN** a look is applied and its strength is set to 50 %
- **THEN** the photo is halfway between its own edits and the full look, and one undo takes the movement of the slider back

#### Scenario: Apply to a selection
- **WHEN** several photos are selected, "Edit all" is on and a look is tapped
- **THEN** the open photo and all selected photos have the look, and one undo takes it back for all of them

#### Scenario: Nothing to save
- **WHEN** the photo has no look and no edits other than crop and geometry
- **THEN** saving is not offered

### Requirement: Formats of edits
Edits SHALL be able to hold a look as a step of its own with a strength, the corners of a perspective with the lines they come from, and a profile of grain. The server SHALL keep, turn, copy, back up and export them like all others, and refuse values outside of their limits. Edits that do not use them MUST be saved as before.

#### Scenario: Page from before an update
- **WHEN** a page that does not know these formats saves other adjustments
- **THEN** the look, the perspective and the profile of the grain stay

#### Scenario: Turned photo
- **WHEN** a photo with a perspective is turned
- **THEN** its corners and lines stay on the same content

#### Scenario: Copy to other photos
- **WHEN** the assistant copies edits to other photos
- **THEN** these get the look and the grain, and keep their own perspective and their own pattern of the grain

#### Scenario: Lookup table of a look
- **WHEN** the look of a photo uses a lookup table that was deleted
- **THEN** the table is kept, and backups of the project contain it

### Requirement: Grain of a film
A user SHALL be able to give a photo the grain of a kind of film, chosen by its name from groups: black and white, color negative, slide and cinema. The names SHALL NOT be those of products as long as none was measured. Each film SHALL be shown on a part of the user's own photo at 100 %, exactly as a tap on it gives, and the preview SHALL NOT wait for these pictures. Strength and size SHALL be offered at once; roughness, film format, color share, shadows, midtones and highlights only for grain of a film. The simple grain in three sizes SHALL stay, and photos that have it SHALL look as before.

#### Scenario: Same grain everywhere
- **WHEN** a photo with the grain of a film is shown as a thumbnail, as a preview and zoomed in, and is exported
- **THEN** all of them have the same grain at the same place, and a smaller picture shows as much of it as if the export was made smaller

#### Scenario: Crop
- **WHEN** a user crops a photo with the grain of a film to its half
- **THEN** the grain is twice as large in the finished photo, as with film

#### Scenario: Judge the grain
- **WHEN** a user opens the grain while the whole photo is shown
- **THEN** a hint says that grain is judged at 100 %, and a button beside it zooms there, and only for films the hint says that a smaller picture shows less of it

#### Scenario: Kind of film that suits the photo
- **WHEN** a user opens the grain of a photo that has none
- **THEN** a black and white photo shows the films for black and white, and any other photo the kind of film used last

#### Scenario: Another film while zoomed in
- **WHEN** a user changes the grain of a film while the photo is shown at 100 %
- **THEN** the server puts it on the visible part only, and does not render the whole photo again

#### Scenario: Size and roughness while their slider moves
- **WHEN** a user moves the slider for the size or the roughness of a film
- **THEN** the photo follows in steps of 5 %, which need no new pattern each time, and has the exact value once the slider rests or is released

#### Scenario: Judge a value while its slider is held
- **WHEN** a user holds the slider for grain, sharpness, structure, clarity or noise still while the photo is zoomed in
- **THEN** the visible part becomes as sharp as after the release, and stays so when the slider is released without another movement
- **AND** with any other slider, it becomes sharp after the release

#### Scenario: Another value before the sharp part is there
- **WHEN** a sharp part is asked for while the server has not yet begun with the one for an older value
- **THEN** the older request is cancelled, and the server does not render the photo for it unless somebody else waits for the same

#### Scenario: Each photo has its own pattern
- **WHEN** the grain of a photo is copied to three others
- **THEN** all have the same film, but none has its grains at the places of another, and a photo that had a pattern keeps it

#### Scenario: The grain of a photo becomes a look
- **WHEN** a user saves the edits of a photo with grain as a look, and taps this look
- **THEN** the look takes the place of the sliders, the photo keeps its pattern and looks the same, and grain that was switched off is no part of the look

#### Scenario: Grain of a look
- **WHEN** a photo has no grain of its own, and its look brings one
- **THEN** the tool names the look and its grain, shows its film and strength as chosen, a film or "None" chosen here takes its place, and one button brings the grain of the look back

#### Scenario: Change the strength of the grain of a look
- **WHEN** a user moves "Amount" while the grain comes from the look
- **THEN** the photo gets the same film with this strength as its own grain

#### Scenario: Amount of another film
- **WHEN** a user chooses another film and has not changed the amount, also if the amount came from a look
- **THEN** the photo gets the standard amount of this film, with which its grain can be seen at 100 %, and an amount that the user has changed stays

#### Scenario: What a film is
- **WHEN** a user chooses a film whose name needs an explanation, also on a phone
- **THEN** the explanation is below the films, and nothing moves

#### Scenario: No grain, and back
- **WHEN** a user chooses "None"
- **THEN** there is no slider for the strength, and choosing the same film again brings back its strength, size and all other values

#### Scenario: Black and white
- **WHEN** a photo is black and white through its edits, its look, its camera profile or the development of film, and has the grain of a color film
- **THEN** the grain is gray in the samples, the preview and the export, and the saved share of color stays for when the photo gets its colors back

#### Scenario: Photo from before
- **WHEN** a photo with fine, medium or coarse grain from an earlier version is opened or exported
- **THEN** each pixel is as before, and the tool shows this size under "Simple"

### Requirement: Versions
A user SHALL be able to keep all edits of a photo, with crop, geometry, repairs and layers, as a named version, bring it back and delete it. Versions belong to the photo in one project and MUST NOT be reachable by others. The original file is not changed or copied.

#### Scenario: Bring back
- **WHEN** a user taps a version
- **THEN** the open photo has exactly the edits of the version, other selected photos stay as they are, and one undo brings the earlier edits back

#### Scenario: Same name
- **WHEN** a user saves a version under a name that a version of this photo has
- **THEN** that version is replaced

#### Scenario: Photo without edits
- **WHEN** a user saves a version of a photo without edits
- **THEN** the version is kept, and choosing it removes all edits

#### Scenario: Turned photo
- **WHEN** a photo is turned after a version was saved
- **THEN** crop, masks and repairs of the version are turned as well

#### Scenario: Images of masks
- **WHEN** only a version still uses the image of a mask or a repair
- **THEN** the cleanup keeps this image

#### Scenario: Too many
- **WHEN** a photo has 50 versions and another one is saved
- **THEN** it is refused with a message

#### Scenario: A delayed list or save
- **WHEN** a user names a version before the list arrives, or enters a second name while saving the first
- **THEN** saving waits for the list so an existing version can be identified, and completion keeps the newer draft and focus

### Requirement: Readable sliders
A slider with two directions SHALL rest in the middle for a photo without edits and show 0. Changes SHALL be shown with a sign, up to 100, or in a real unit where there is one. Every slider SHALL have a name for screen readers.

#### Scenario: Unedited photo
- **WHEN** a user opens the exposure tool for a photo without edits
- **THEN** exposure, contrast, highlights and shadows rest in the middle and show 0

#### Scenario: Unequal range
- **WHEN** a user moves the contrast to its left or right end
- **THEN** it shows −100 or +100

### Requirement: Small and large steps
With Shift, an arrow key SHALL move a slider ten steps, with Alt a tenth of a step. While Alt is held, a slider SHALL follow the mouse at a tenth of its speed. A movement SHALL be one step to undo, also with a rest on the way.

#### Scenario: Fine exposure
- **WHEN** a user holds Alt and presses the right arrow key on the exposure
- **THEN** the photo becomes 0.005 stops brighter

#### Scenario: Rest while dragging
- **WHEN** a user drags a slider, waits two seconds and drags on
- **THEN** one undo takes the whole movement back

### Requirement: Points of a curve
A point SHALL only be added on the line of a curve, where it does not change the photo before it is moved. The chosen point SHALL show its input and output as numbers that can be entered, and SHALL have a button to delete it. Both ends stay. Behind a curve and above the levels, the brightness of the photo SHALL be shown.

#### Scenario: Press beside the line
- **WHEN** a user presses into the empty corner of the curve
- **THEN** the curve stays as it is

#### Scenario: Drag a point
- **WHEN** a user presses on the line and drags
- **THEN** a new point follows, and one undo takes it back

#### Scenario: Scroll on a phone
- **WHEN** a user swipes up beside the line of the curve
- **THEN** the tools scroll to its numbers, and the chosen point stays chosen

### Requirement: Enter a value
The value of a slider SHALL be editable as a number. A number outside the range SHALL be set to its nearest end. Enter SHALL accept the number and Escape SHALL discard it. Both SHALL return focus to the value and leave the active tool open.

#### Scenario: Type a number
- **WHEN** a user taps the value of the contrast, types 25 and presses Enter
- **THEN** the contrast is +25

#### Scenario: Cancel a number while painting
- **WHEN** a user types a new brush size and presses Escape
- **THEN** the old size has focus and the brush stays active
- **AND** pressing Escape again puts the brush away

### Requirement: Order of the tools
The tools SHALL be in parts, in the order of the work and the same on every device: develop, light, color, crop, detail, looks and retouch. "Develop" has what makes a photo out of the file: the profile of the camera, the calibration and the development of film (see `camera-profiles` and `film-studio`). Beside a wide photo, the mask of a chosen layer comes before them (see `photo-layers`). In each part, the most frequent tool comes first. Each part SHALL have a symbol and a word. The parts MUST NOT change with the kind of the photo. If they do not fit beside each other, the bar SHALL show that it goes on. On a wide screen, only the first tool of a part SHALL be open at first. Until the user chooses a part, the tools SHALL begin with "develop" for a RAW photo and for scans of film, and with "light" for others. A photo is known as a scan if it was developed as film or has data of its film; that the tools for film are on says nothing about it. The device SHALL remember the part, which tools are open, and the chosen channel or color of a tool. A part and a tool with changes SHALL be marked, also while they are closed.

#### Scenario: Parts for the whole photo
- **WHEN** a user edits the photo itself on a computer or a phone
- **THEN** the first six parts are Develop, Light, Color, Crop, Detail and Looks, in that order
- **AND** the last part is Retouch on a computer, where layers are above the parts, and Layers on a phone, where it also contains retouching

#### Scenario: Closed tool with changes
- **WHEN** a photo has a vignette and its tool is closed
- **THEN** the name of the tool is marked as changed

#### Scenario: First time on a device
- **WHEN** a user opens the edits of a RAW photo on a device where they have not chosen a part yet
- **THEN** "Develop" is open, and for a JPEG that is no scan it is "Light"

#### Scenario: Photos of different kinds
- **WHEN** a user goes from a RAW photo to a JPEG while "Develop" is open
- **THEN** "Develop" stays open and says that there is nothing to develop, and the bar has the same parts

### Requirement: Tools on the photo
While a tool acts on the photo, arrow keys, Home and End SHALL NOT open another photo. Rating shortcuts that can advance to another photo SHALL wait as well. A focused handle or control SHALL keep its own keys. Closing the section or panel that holds the tool, or switching away from its controls, SHALL end the tool and keep completed edits. The mask brush stays ready while adjusting the same layer as specified in `photo-layers`. The crop keeps its own Done and Cancel controls as specified in `photo-crop`.

#### Scenario: Arrow keys after a click
- **WHEN** a user clicks Heal and presses the right arrow key
- **THEN** the same photo stays open and Heal stays pressed
- **AND** after Escape ends Heal, the right arrow key opens the next photo

#### Scenario: Close the controls
- **WHEN** a user closes Retouch on a wide screen or chooses another tool on a phone while repairing a photo
- **THEN** the repairs stay, the brush is gone and Escape has no hidden tool to end
- **AND** opening Retouch again leaves its buttons unpressed

### Requirement: One tool at a time
A tool with changes SHALL offer in its head to reset it, and to show the photo without it for as long as a button is held. Holding SHALL NOT change the edits. The crop cannot be hidden, because the photo would change its shape.

#### Scenario: What does the vignette do?
- **WHEN** a user holds the eye of the vignette
- **THEN** the photo is shown without the vignette and with all other edits, and with it again after letting go

### Requirement: Actions for all edits
On a wide screen, undo, redo, copy, paste, the versions and reset all edits SHALL stay in sight above the tools. On a phone, undo and redo SHALL stay in sight, and the versions and reset all edits SHALL be below the tools of every part. Copying and pasting SHALL be confirmed, with the number of photos that changed and with undo.

#### Scenario: Change parts while editing the whole photo
- **WHEN** a user switches from Light to Looks
- **THEN** "Versions" stays before "Reset all", above the parts on a wide screen and below the tools on a phone

#### Scenario: Select a layer
- **WHEN** a user selects a layer instead of the photo
- **THEN** "Versions" and "Reset all" are disabled in place on a wide screen and omitted on a phone until the photo is selected again (see `photo-layers`)

#### Scenario: Paste to three photos
- **WHEN** a user copies the edits of a photo, selects three others and presses V
- **THEN** a message says that three photos got them and offers to undo it

#### Scenario: Only a crop was copied
- **WHEN** a user copies the edits of a photo that has only a crop or a perspective, and pastes them
- **THEN** the app asks which edits to paste, with these chosen, as every photo has its own crop

### Requirement: Reset a single value
A changed value SHALL be highlighted and offer a reset that leaves all other values as they are. The reset can be undone.

#### Scenario: Reset with a finger
- **WHEN** a user has changed exposure and contrast and presses the reset next to the contrast
- **THEN** the contrast is 0 again and the exposure stays

### Requirement: Saturation of the whole photo
A user SHALL be able to change the saturation and the vibrance of a whole photo. Vibrance changes pale colors more than strong ones. Preview and export MUST show the same result.

#### Scenario: Black and white
- **WHEN** a user moves the saturation to −100 and exports the photo
- **THEN** the exported photo contains only gray

#### Scenario: Gray areas
- **WHEN** a user raises saturation and vibrance
- **THEN** gray areas stay gray

### Requirement: Hue of a color range
The hue of a color range SHALL be shifted by at most 30 degrees to both sides.

#### Scenario: Value of an earlier version
- **WHEN** a photo with a saved hue beyond the range is opened
- **THEN** the shift is 30 degrees

### Requirement: Automatic corrections that suit the photo
The app SHALL derive automatic corrections of exposure, white balance and horizon from the photo itself, and SHALL leave parts alone that need no correction or that offer nothing to go by. Other edits SHALL stay. A photo SHALL only be straightened if its upright lines, parallel level ones, or a single straight line across the photo between two areas of different brightness, like a horizon, clearly say by how much, and by at most 7.5 degrees: the lines of a wall seen from the side, or those that run together because the camera looked up, are not a tilted horizon.

A crop that somebody chose SHALL be replaced only by "Auto" of the crop tool and by "Straighten", for scans of film as for any other photo, and one step SHALL bring it back. "All corrections" and developing a scan SHALL leave it.

#### Scenario: Dark photo
- **WHEN** a user corrects the exposure of a photo that is too dark
- **THEN** it becomes brighter, and a photo with good brightness keeps it

#### Scenario: Tilted photo
- **WHEN** a user straightens a photo with clear lines that are slightly tilted
- **THEN** the lines are level or upright, and the photo has no empty corners

#### Scenario: Tilted sea
- **WHEN** a user straightens a photo with a tilted horizon above waves and below clouds
- **THEN** the horizon is level

#### Scenario: Waves alone
- **WHEN** a user straightens a photo in which only waves or a mountain slope form a line
- **THEN** it stays as it is

#### Scenario: Photo with a crop
- **WHEN** a user applies all corrections to a photo that is already cropped
- **THEN** its crop stays as it is

### Requirement: Room for the tools
The tools SHALL have room also with large text and in a low window: on a wide screen, everything in the panel SHALL scroll together before a tool gets less than 15 rem of height, and on a phone the row with the tools of a part SHALL scroll along with the buttons beside it.

#### Scenario: Text at 200 %
- **WHEN** a user edits with text at 200 %, on a phone or on a computer
- **THEN** every tool can be reached and used

### Requirement: Automatic corrections within reach
The tools for exposure, color and crop SHALL offer "Auto" beside their title, on every device. In the crop tool, it crops a developed scan of film to its picture and straightens it, and straightens the horizon of any other photo.

#### Scenario: Phone
- **WHEN** a user opens the exposure tool on a phone
- **THEN** "Auto" is there without opening a menu

#### Scenario: Nothing to straighten
- **WHEN** a user presses "Auto" of the crop tool, and the photo has no clear lines that are tilted
- **THEN** the photo and its crop stay as they are, and a message says so

#### Scenario: Straightened photo
- **WHEN** "Auto" of the crop tool straightens a photo
- **THEN** a message says by how many degrees, says if it took the place of an own crop, and offers to undo it

#### Scenario: The crop fits
- **WHEN** a user presses "Auto" of the crop tool, and the photo or the scan has just this crop already
- **THEN** a message says that the crop fits, and not that nothing was found

#### Scenario: Perspective with lines
- **WHEN** a user presses "Auto" of the crop tool on a photo whose perspective was set with lines
- **THEN** its crop and its angle stay, and a message says why

#### Scenario: Wall seen from the side
- **WHEN** a user straightens an upright photo of a house whose rows of windows run to one side
- **THEN** the photo stays as it is

### Requirement: Result of an automatic correction
The app SHALL say what was corrected or that there is nothing to correct, and SHALL undo the correction of all photos in one step.

#### Scenario: Selection
- **WHEN** a user corrects several photos at once
- **THEN** a message says how many were corrected and offers to undo it

#### Scenario: Nothing to correct
- **WHEN** a photo needs no correction
- **THEN** a message says so, and the photo stays as it is

#### Scenario: No connection
- **WHEN** the photos cannot be analysed
- **THEN** an alert explains the failure and offers "Try again" until the user acts or dismisses it

#### Scenario: Only some photos could be analysed
- **WHEN** one photo was corrected, another needed no correction and a third could not be analysed
- **THEN** the alert reports the correction and the failure and offers "Undo" for the correction
- **AND** "Try again" repeats the same correction only for the third photo, even if the selection changed

### Requirement: Values have limits
The server SHALL refuse edits with values that are no finite numbers or far outside of what the interface offers. Whatever the values are, rendering a photo SHALL NOT end the server or use memory without a limit.

#### Scenario: Huge radius
- **WHEN** a request asks for sharpening with a radius of a million pixels
- **THEN** it is refused, and other requests are answered as before

#### Scenario: Edits that take hours
- **WHEN** the strokes and repairs of an edit need far more time or memory than anything drawn by hand
- **THEN** rendering is refused before it starts, and other photos are shown as before

### Requirement: Tones and colors
Users SHALL be able to change whites, blacks and midtones, levels for all colors or one channel, a brightness curve that keeps the colors, a black and white mix of eight colors, and the color of dark, middle, bright and all tones. Color ranges, channels and tones with changes SHALL be marked. Split toning, which color grading contains, SHALL only be offered for photos that have it. Texture, sharpening only at edges, and removing purple and green fringes SHALL be offered with the details. Layers SHALL offer the same, except for the fringes. Preview and export SHALL look the same.

#### Scenario: Levels
- **WHEN** a user moves the black point beyond the white point
- **THEN** the black point stays below it

#### Scenario: Exposure or midtones
- **WHEN** a user looks at the sliders for exposure
- **THEN** one sentence says that exposure changes all tones, and midtones leaves black and white as they are

### Requirement: Tones from the photo
The black point and the white point of the levels, and a point on a curve, SHALL be able to be taken from a place in the photo, for the chosen channel, on the whole photo and on layers. The tone SHALL be the one that the tool gets, after the edits that come earlier. Escape SHALL end the choice without a change.

#### Scenario: Black from the photo
- **WHEN** a user chooses "Pick black" and taps a place in the photo
- **THEN** this place becomes black, and black stays below white

#### Scenario: Tone on the curve
- **WHEN** a user picks a tone in the photo for a curve
- **THEN** the curve has a point there, and the photo looks the same until the point is moved

#### Scenario: Another channel
- **WHEN** a user chooses another channel while a tone is being picked
- **THEN** a tap on the photo does not change the channel before

### Requirement: Color or black and white
At the top of the part "Color" there SHALL always be a choice between color and black and white, for the whole photo and for a layer. On a phone, which shows one tool at a time, it SHALL stand in the first tool of each side. Below it, only the tools that suit the choice SHALL be shown: temperature, tint, vibrance, saturation, HSL, point color and color grading for color; the mix of eight colors, filters as a start for it and toning with the color wheels for black and white, with temperature and tint under "More". Values of the other side SHALL be kept but SHALL NOT act: saturation, vibrance, HSL and point colors are set aside while a photo is black and white, and toning and color grading are kept apart in both directions. Resetting a tool SHALL NOT change the choice. Without any colors, such as with the profile ACROS, all tools that change colors SHALL be disabled except temperature and tint, and a sentence SHALL say why. Photos that were saved with both SHALL look the same as before, and the tools SHALL say so and offer to set the colors aside.

#### Scenario: Switch off black and white
- **WHEN** a user switches to black and white and back to color
- **THEN** the photo has the same colors as before, and the mix is kept for the next time

#### Scenario: Toning
- **WHEN** a user tones a black and white photo and switches back to color
- **THEN** the photo has the color grading it had before, and the toning is back with black and white

#### Scenario: Reset the mix
- **WHEN** a user resets the tool "Black & White"
- **THEN** the mix and its filter are gone, and the photo stays black and white

#### Scenario: Photo with little saturation
- **WHEN** a photo with a saturation of −100 is switched to black and white
- **THEN** each of the eight colors can still be made brighter or darker

#### Scenario: Filter
- **WHEN** a user chooses the red filter
- **THEN** the sliders of the mix have its values and can be changed, and a blue sky is darker

#### Scenario: Several photos
- **WHEN** a user edits several selected photos together and switches to black and white
- **THEN** each of them is black and white, and gets its own colors back later

#### Scenario: Profile without colors
- **WHEN** the camera profile of a RAW photo is black and white, such as ACROS
- **THEN** the tools say that there are no colors to mix, and "Use a color profile" brings the colors back

#### Scenario: Look in black and white
- **WHEN** a photo has a look such as "Mono", which is applied after its own tools
- **THEN** the choice still says what the photo itself is, and does not change
- **AND** the panel says how much of the colors the look takes, also from toning, and offers to remove it
- **AND** a layer, which comes after the look, has no colors to change if the look takes all of them

#### Scenario: Look that tints a black and white photo
- **WHEN** a photo is black and white by its own choice and gets a look that tints, such as "Golden light"
- **THEN** the look tints its grays, as a toned black and white photo, and the choice stays "Black & White"

#### Scenario: Black and white negative
- **WHEN** a scan was developed as a black and white negative
- **THEN** the tools say that it has no colors to change, and offer to tone it

#### Scenario: Older photo with "Mono"
- **WHEN** a photo got the look "Mono" while looks still changed the sliders
- **THEN** it looks the same as before

### Requirement: Color wheels
Color grading SHALL show the wheels for shadows, midtones, highlights and all tones, with the names these have in all other tools, at the same time, all in sight without scrolling at every supported screen size with text of normal size, and blending and balance once for all. With enough room, each SHALL have its brightness and a reset; otherwise these MAY be only at the large wheel, and a mark SHALL show that a brightness is changed. A wheel SHALL be able to be made large in the same area, without moving what is below it, and SHALL then show hue and saturation as numbers that can be typed, its brightness and its reset, all in sight. The wheels SHALL work with a mouse, a finger, the keyboard and a screen reader, from a panel width of 320 px on, for the whole photo and on layers.

#### Scenario: Drag
- **WHEN** a user drags the mark on a color wheel
- **THEN** the photo follows, the other wheels stay as they are, and one undo takes the whole movement back

#### Scenario: Finger
- **WHEN** a finger moves on a wheel
- **THEN** the color changes, and the tools do not scroll

#### Scenario: Touching the mark
- **WHEN** a user presses on the mark without moving it
- **THEN** the color stays the same

#### Scenario: Keyboard
- **WHEN** a wheel has the focus and an arrow key is pressed
- **THEN** left and right change the hue by 1° and up and down the saturation by 1, with Shift ten times as much, and the open photo stays the same

#### Scenario: Large wheel
- **WHEN** a user presses the name of a wheel
- **THEN** it takes the place of all four, hue and saturation can be typed, and "All wheels", Escape or, in the app, the back of the phone leads back, without leaving the edit

#### Scenario: Reset one wheel
- **WHEN** a user resets one wheel
- **THEN** its color and its brightness are as without edits, and the other wheels keep theirs

### Requirement: Point colors
Users SHALL be able to take up to eight colors from a photo and change only colors similar to them: hue, saturation, brightness and how alike they are. The range of similar colors SHALL be adjustable.

#### Scenario: Take a color
- **WHEN** a user chooses "Take a color" and taps a place in the photo
- **THEN** the color of this place, after the edits that come earlier, is added and chosen, and the photo does not change yet

#### Scenario: On a layer
- **WHEN** a layer is chosen while a color is taken
- **THEN** the color belongs to the layer, and the rest of the photo stays as it is

### Requirement: Incremental browser storage
When many photos wait for a connection, a change to one photo SHALL only require
a bounded part of the list to be written again. The browser SHALL preserve the
basis for conflict resolution and SHALL keep a readable copy of earlier changes
until their replacement is stored or the server has answered for them.

#### Scenario: Another edit while offline
- **WHEN** a user edits one of a thousand waiting photos and immediately reloads
- **THEN** the browser has written only a small part of the list
- **AND** all changes are present, including the latest edit with its original basis

#### Scenario: No room during recovery
- **WHEN** the browser reads changes left by an earlier page and cannot write a replacement
- **THEN** the original changes are still available after another restart

#### Scenario: A late answer from another session
- **WHEN** the user changes accounts while the server is saving a photo
- **THEN** the answer cannot change the waiting edits or their basis in the new session
