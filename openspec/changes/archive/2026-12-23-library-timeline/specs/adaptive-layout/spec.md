## MODIFIED Requirements

### Requirement: Main navigation
Projects, library and archive SHALL be reachable from each other with one tap and SHALL mark the current page. Compact screens show this navigation at the bottom, or at the side if they are lower than 500 px. Wide screens show it in the header.

#### Scenario: From the library to the archive on a phone
- **WHEN** a user taps Archive in the library
- **THEN** the archive opens and is marked as the current page

#### Scenario: Phone in landscape
- **WHEN** the library is opened at 844×390
- **THEN** the navigation is at the left edge and photos use at least 60 % of the height
