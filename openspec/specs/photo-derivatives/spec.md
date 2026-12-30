# photo-derivatives Specification

## Purpose
Thumbnails and previews that look sharp on every screen and load from the browser cache.

## Requirements

### Requirement: Sharp detail view
The system SHALL provide a preview with a long edge of up to 2048 px for every imported photo, and the detail view SHALL show it.

#### Scenario: Open a JPEG
- **WHEN** a user opens an imported 24 MP JPEG
- **THEN** the detail view shows a 2048 px preview instead of the grid thumbnail

#### Scenario: Preview still loading
- **WHEN** the preview has not arrived yet
- **THEN** the thumbnail is shown in its place at the same position and size

#### Scenario: Photo imported before this change
- **WHEN** a photo has no 2048 px preview
- **THEN** the largest existing derivative is served and the preview is created in the background

### Requirement: Cacheable image files
Versioned image URLs SHALL be cacheable without revalidation. Unversioned URLs SHALL support revalidation.

#### Scenario: Reopen a project
- **WHEN** a user opens a project again
- **THEN** its thumbnails are loaded from the browser cache

#### Scenario: Unchanged file
- **WHEN** a client sends the known ETag for an unversioned image URL
- **THEN** the server answers 304 without a body

### Requirement: Colour fidelity
Derivatives SHALL keep the colour profile of the source and SHALL be upright.

#### Scenario: Rotated phone photo
- **WHEN** a photo carries an EXIF orientation and a Display P3 profile
- **THEN** its derivatives are upright and contain the profile

### Requirement: Fitting grid images
The system SHALL provide grid images with a long edge of 256, 512 and 1024 px for every photo, and grids and project covers SHALL load the smallest one that looks sharp on the screen.

#### Scenario: Phone
- **WHEN** a project shows square, 3:2 or 2:3 photos in 125 px square tiles at three pixels per CSS pixel
- **THEN** the tiles load the 512 px images

#### Scenario: Larger tiles on a phone
- **WHEN** a 3:2 or 2:3 photo fills a 190 px square tile at three pixels per CSS pixel with normal data use
- **THEN** the tile loads the 1024 px image to keep the cropped area sharp

#### Scenario: Data Saver on a high-density screen
- **WHEN** the browser requests reduced data use for the same cropped tile
- **THEN** the tile can use the 512 px file if the cropped area keeps at least 1.5 pixels per CSS pixel
- **AND** opening and zooming the photo retain the usual resolution

#### Scenario: Photo imported before this change
- **WHEN** a photo has no 512 px image
- **THEN** the other sizes are offered and the missing one is created in the background from the existing preview

#### Scenario: Photo without a usable file
- **WHEN** the missing image cannot be created, because the file is lost or damaged
- **THEN** the worker tries it again after a week, and not at every start

#### Scenario: Import at the same time
- **WHEN** photos are imported while images of older photos are still missing
- **THEN** the older photos wait until the import is over

#### Scenario: Cover of a project
- **WHEN** a cover is shown 435 px wide on a screen with one pixel per CSS pixel
- **THEN** the 512 px image is loaded instead of enlarging the 256 px one

### Requirement: The opened photo comes first
When a photo is opened, nothing else SHALL compete with loading it.

#### Scenario: From the grid
- **WHEN** a photo is opened from the grid
- **THEN** its placeholder and the strip show the images already loaded for the grid without new requests

#### Scenario: Neighbours
- **WHEN** the opened photo is still loading
- **THEN** its neighbours are not requested yet, and are loaded ahead afterwards

#### Scenario: Going through photos quickly
- **WHEN** a user passes several photos with the arrow keys and stays at one of them
- **THEN** the small picture of each is shown at once, and only the photo where the user stays loads its large picture and its details

#### Scenario: Edited photos
- **WHEN** a project with photos is open
- **THEN** the renderer is started before a photo is opened or a slider is moved

#### Scenario: Details arrive later
- **WHEN** an edited photo is opened and its details are still loading
- **THEN** it is drawn with the edits known from the list, never without them

#### Scenario: Photo without a capture date
- **WHEN** such a photo is opened again
- **THEN** its original file is not read again

### Requirement: Real pixels while zoomed in
While a photo is magnified beyond its preview, the detail view SHALL show the visible part from the original in the resolution of the screen, with the adjustments that are shown. Until it has arrived, and if it cannot be loaded, the preview SHALL stay visible. RAW photos use the full preview of the camera.

#### Scenario: Check the focus
- **WHEN** a user magnifies a photo with 24 megapixels four times
- **THEN** the visible part shows details that the preview with 2048 pixels does not have

#### Scenario: Adjusted photo
- **WHEN** the photo has a crop and adjustments, or has been turned
- **THEN** the visible part has them as well and lies exactly on the preview

#### Scenario: Move around
- **WHEN** a user moves a magnified photo on a Raspberry Pi 5 whose first part has been shown
- **THEN** the server needs less than 100 milliseconds for the next part

#### Scenario: Photo of somebody else
- **WHEN** a part of a photo of another account is requested
- **THEN** the server answers that there is no such photo

### Requirement: Zoom reserve in the direction of movement
The viewer SHALL request only a small border on first zoom or after a jump.
It SHALL keep screen resolution throughout the visible area and may extend
the border in the direction of a pan, less on a limited connection.

#### Scenario: Check focus
- **WHEN** a user zooms to 100 percent in the centre of a large photo
- **THEN** the first region includes every visible pixel with about five percent extra on each side

#### Scenario: Pan on a fast connection
- **WHEN** a user moves right within the same magnification
- **THEN** the next region can include more pixels on the right so another small step needs no request

### Requirement: Detail from a local Android photo
When a photo is only on the phone, the Android library and project viewers SHALL obtain detail locally for suitable unedited JPEGs. They SHALL bound the number of decoded pixels, honour EXIF rotation and reflection, and keep the preview when detail is unavailable. Requests MUST NOT leave the phone or expose a file outside the active library.

#### Scenario: Check focus offline
- **WHEN** a user zooms beyond the preview into a mirrored or rotated local JPEG
- **THEN** the detail lies on the same part of the upright photo, even while saving mobile data

#### Scenario: A different picture is needed
- **WHEN** an edit, another photo or a new position supersedes a pending request
- **THEN** the old reply cannot replace the new view or cover edits

#### Scenario: No suitable original
- **WHEN** the format or edits are unsupported, the photo changed, permission was withdrawn or the file belongs to another account
- **THEN** the viewer keeps its preview without requesting the original from a server

### Requirement: Android preview work

Local Android decoders SHALL share a memory allowance and give priority to pending detail requests. Exports SHALL still make progress. In-flight preview work SHALL only be shared within the current page and account for the same source version and size.

#### Scenario: An export waits for a slot
- **WHEN** a local export is waiting while the user continues zooming
- **THEN** at most three new foreground jobs pass it and full-resolution jobs do not overlap

#### Scenario: The page closes
- **WHEN** an Android thumbnail provider is still working as the page closes
- **THEN** the app signals cancellation and does not fall back to a full decode after cancellation

#### Scenario: Local preview storage fills
- **WHEN** new previews push the cache over its budget
- **THEN** one cleanup at a time frees space for more previews and leaves pinned photos and lists in place

### Requirement: First 1:1 view of a large JPEG

For an eligible large upright baseline JPEG, the native renderer SHALL be able to produce a 1:1 detail without keeping a full decoded image. Its output SHALL match the bytes from the finished photo.

#### Scenario: Check focus before or after a local exposure adjustment
- **WHEN** a small part of an eligible image is requested at source resolution, unedited or with only exposure adjusted (for example, +0.3)
- **THEN** the part matches the full render, including at a fractional position or an image edge
- **AND** the original stays unchanged

#### Scenario: Unsupported source or edit
- **WHEN** a file needs rotation, a different decoder, scaling or an unverified edit
- **THEN** the native shortcut declines the request and the existing full renderer remains responsible for it

### Requirement: Reuse the active JPEG decoder

The server SHALL bound reusable JPEG rows in bytes and time and isolate them by account, original version and rendering parameters. A 1:1 region SHALL equal the corresponding region of the finished photo.

#### Scenario: Pan across an eligible JPEG
- **WHEN** another visible part uses rows still retained by the decoder
- **THEN** the server can render those pixels without rescanning the file or preparing the full photo
- **AND** moving down can continue from the last row

#### Scenario: Move before the retained rows
- **WHEN** an earlier row is needed
- **THEN** the decoder restarts or the server uses the ordinary renderer
- **AND** insufficient capacity, an ineligible file or an unsupported edit cannot change the image

#### Scenario: Leave the photo
- **WHEN** the decoder is idle, the source changes or memory is scarce
- **THEN** reusable rows can be dropped without affecting the original or pending edits
