## ADDED Requirements

### Requirement: Desktop window resources
The desktop launcher SHALL open the page as soon as its server is ready and
SHALL avoid routing resource requests through Python when the window has no
listeners for them. Minimizing the window SHALL leave the page able to save
changes and the server able to finish exports.

#### Scenario: Cold start
- **WHEN** the local server starts listening
- **THEN** the launcher can proceed without waiting for a polling interval

#### Scenario: Loading a grid
- **WHEN** the desktop window loads thumbnails without request listeners
- **THEN** the browser handles the requests and its usual HTTP cache policy applies

#### Scenario: Work in the background
- **WHEN** the window is minimized and restored during an export
- **THEN** the export continues and the same page remains open

#### Scenario: Window fails to open
- **WHEN** the launcher exits after a failed window check
- **THEN** it stops its own server and leaves a previously running server alone
