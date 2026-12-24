## ADDED Requirements

### Requirement: Import where the photos are shown
On phones, the photo grid of a project SHALL offer the import without changing the tab or scrolling.

#### Scenario: Import into a project
- **WHEN** a user opens a project on a phone
- **THEN** an import button is visible above the photos

### Requirement: Receive photos from other apps
The installed app SHALL accept photos shared from other apps and SHALL ask for their destination before importing them.

#### Scenario: Into a project
- **WHEN** a user shares three photos from the gallery and chooses a project
- **THEN** they are imported into this project and the project opens

#### Scenario: New project
- **WHEN** a user enters a name for a new project
- **THEN** the project is created and receives the photos

#### Scenario: Not signed in
- **WHEN** photos are shared while the user is signed out
- **THEN** they are offered for import after signing in

#### Scenario: Upload fails
- **WHEN** the connection breaks during the import
- **THEN** the photos that are missing stay on the page and can be tried again
