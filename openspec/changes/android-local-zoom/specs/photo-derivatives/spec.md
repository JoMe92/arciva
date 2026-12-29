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
