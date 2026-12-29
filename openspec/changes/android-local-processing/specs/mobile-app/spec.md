## ADDED Requirements

### Requirement: Editing on this phone
The Android app SHALL let a user start without an account, edit a photo from the local library
and save or share a separate JPEG without network access. The original MUST stay unchanged.

#### Scenario: An edit with no server
- **WHEN** a user changes exposure, closes the app, opens the photo again and exports it
- **THEN** the saved change is visible, the JPEG has the requested dimensions up to the device limit and no request leaves the phone

#### Scenario: A device or edit without native support
- **WHEN** the installed app cannot render the requested edit natively
- **THEN** the existing local renderer handles it, or the app reports the skipped photo, without silently dropping edits

### Requirement: Work while the user moves
The app SHALL limit the decoded pixels it keeps for thumbnails and give the visible photos priority. A preview of lower resolution MAY be shown while a control moves but MUST NOT become the source of a full export.

#### Scenario: Let go of a slider
- **WHEN** a slower phone reduces the preview while dragging
- **THEN** the latest edit is rendered at the usual preview size when the control rests

### Requirement: Installation without internet permission
A separate Android build SHALL omit the internet permission, open the local library directly and hide the server form. It SHALL have its own application ID.

#### Scenario: An installation alongside the connected app
- **WHEN** a user opens Arciva Local with a working network
- **THEN** it shows only its own library and Android grants it no internet permission

### Requirement: Local adjustments
The editor SHALL save brush strokes, gradients, healing and cloning with a local photo. It MUST NOT offer operations requiring files unavailable on this device.

#### Scenario: Saving a repair
- **WHEN** a user reopens a photo with a painted mask and a healing stroke
- **THEN** both are editable and are included in export without downloading another image
