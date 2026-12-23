## MODIFIED Requirements

### Requirement: Controls leave room for content
On screens lower than 500 px, controls above the content SHALL take one row, and the login form SHALL be fully visible. On higher phones, the controls of the library SHALL take at most two rows while nothing is searched or filtered.

#### Scenario: Library in landscape
- **WHEN** the library is opened at 844×390
- **THEN** source, search and filters are in one row

#### Scenario: Login in landscape
- **WHEN** the login page is opened at 844×390
- **THEN** both fields, "Log in" and "Create one" are visible without scrolling

#### Scenario: Library on a small phone
- **WHEN** the library is opened at 360×640
- **THEN** the photos start within the upper 30 % of the screen

#### Scenario: Select on a small phone
- **WHEN** a user taps "Select" in the library at 360×640
- **THEN** the photos stay where they are, and the number of selected photos, "Select all" and "Done" are in the first row
