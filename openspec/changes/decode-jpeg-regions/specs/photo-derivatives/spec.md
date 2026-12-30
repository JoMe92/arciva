## ADDED Requirements

### Requirement: First 1:1 view of a large JPEG

For an eligible large upright baseline JPEG, the native renderer SHALL be able to produce a 1:1 detail without keeping a full decoded image. Its output SHALL match the bytes from the finished photo.

#### Scenario: Check focus before or after a local exposure adjustment
- **WHEN** a small part of an eligible image is requested at source resolution, unedited or with only exposure adjusted (for example, +0.3)
- **THEN** the part matches the full render, including at a fractional position or an image edge
- **AND** the original stays unchanged

#### Scenario: Unsupported source or edit
- **WHEN** a file needs rotation, a different decoder, scaling or an unverified edit
- **THEN** the native shortcut declines the request and the existing full renderer remains responsible for it
