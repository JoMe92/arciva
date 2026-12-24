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
The app SHALL load page code on demand, and text responses SHALL be compressed. The code of the opened page and its first data SHALL be requested without waiting for the login check.

#### Scenario: Open the project list
- **WHEN** a user opens the project list
- **THEN** the code of the photo workspace is not part of the initial script

#### Scenario: Open a project link
- **WHEN** a logged in user opens the link of a project
- **THEN** the login check, the code of the workspace and the first photos are requested at the same time

#### Scenario: Not logged in
- **WHEN** a visitor without a session opens the link of a project and logs in
- **THEN** the project is shown

#### Scenario: Quick start
- **WHEN** the app starts within 300 ms
- **THEN** no loading screen flashes up

### Requirement: Parallel requests
Reading photos SHALL not depend on database writes.

#### Scenario: Many thumbnails during an import
- **WHEN** a grid loads its thumbnails while photos are imported
- **THEN** no request fails because the database is locked

### Requirement: Images of the right size
Tiles SHALL load the smallest available image that looks sharp on the screen.

#### Scenario: Covers on a phone
- **WHEN** the start page is opened on a phone with two tiles per row and three pixels per point
- **THEN** the covers are loaded with 512 px

### Requirement: New versions are announced
When the browser has a new version but still shows the old one, the app SHALL say so and offer to load it. It SHALL NOT reload by itself, and SHALL NOT ask while photos are uploaded.

#### Scenario: After an update of the server
- **WHEN** a user opens the app after an update
- **THEN** a message offers to load the new version, and "Later" closes it
