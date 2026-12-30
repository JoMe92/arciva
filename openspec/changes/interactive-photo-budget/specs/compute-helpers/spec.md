## ADDED Requirements

### Requirement: Reserve render capacity before decoding
The server SHALL share its automatic limit for image rendering between full size views, exports, galleries and preview generation in the same process. It SHALL estimate working memory from the known size and processing of the photo. Reusable zoom results SHALL have separate limits on memory and time.

#### Scenario: An export is running when the user zooms
- **WHEN** a request for original pixels and more exports are waiting for rendering capacity
- **THEN** the visible region has priority and after at most three such turns the oldest waiting background photo has a turn

#### Scenario: The user leaves before a render starts
- **WHEN** the last viewer leaves while a photo waits for capacity
- **THEN** that photo gives up its place and the next eligible request can start

#### Scenario: An unusually large photo
- **WHEN** one photo would take the whole working memory budget
- **THEN** it waits for other running jobs, runs alone and returns its reservation even if the decoder fails

#### Scenario: Inspect two positions
- **WHEN** a viewer requests different parts of a large JPEG which can be decoded separately
- **THEN** the server may prepare the whole photo for further movement if it fits the cache and leaves capacity for another request
