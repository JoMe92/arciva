## ADDED Requirements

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
