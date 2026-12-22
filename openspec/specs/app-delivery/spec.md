# app-delivery Specification

## Purpose
How the server delivers the app and its data quickly and reliably.

## Requirements

### Requirement: Direct links
Every page SHALL load from its URL, also on the first visit.

#### Scenario: Shared project link
- **WHEN** a browser without the installed app opens a project URL
- **THEN** the app is served

#### Scenario: Missing file
- **WHEN** a script or API path does not exist
- **THEN** the server answers 404

### Requirement: Small first load
The app SHALL load page code on demand, and text responses SHALL be compressed.

#### Scenario: Open the project list
- **WHEN** a user opens the project list
- **THEN** the code of the photo workspace is not part of the initial script

### Requirement: Parallel requests
Reading photos SHALL not depend on database writes.

#### Scenario: Many thumbnails during an import
- **WHEN** a grid loads its thumbnails while photos are imported
- **THEN** no request fails because the database is locked
