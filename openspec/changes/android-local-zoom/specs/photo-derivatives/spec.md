## ADDED Requirements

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
