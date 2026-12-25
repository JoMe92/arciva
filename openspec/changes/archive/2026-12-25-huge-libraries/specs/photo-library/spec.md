## MODIFIED Requirements

### Requirement: Response time with many photos
Listing photos SHALL use indexes and SHALL NOT read data that the list does not show.

#### Scenario: Library with 5,000 photos on a Raspberry Pi 5
- **WHEN** a client requests the first page of the library
- **THEN** the server answers within 200 ms

#### Scenario: Library with 30,000 photos
- **WHEN** a user opens a library with 30,000 photos on a Raspberry Pi 5
- **THEN** the first page has the same limit of 200 ms, and the page only draws the tiles near the screen

#### Scenario: Library with 300,000 photos
- **WHEN** a user opens a library with 300,000 photos on a Raspberry Pi 5
- **THEN** the first photos are shown within about a second, and all others follow with one request that only has what a grid needs to lay them out

#### Scenario: Photos of a very long list
- **WHEN** a user jumps to photos in a list that was loaded without details
- **THEN** names, pictures and projects are only loaded for the photos on the screen, and the tiles show their date until then

#### Scenario: Statistics of the database
- **WHEN** the library has grown a lot since the database counted its photos
- **THEN** the worker lets it count again, so that it keeps choosing the right index

#### Scenario: Update of an existing installation
- **WHEN** a version with a new index starts with an older database
- **THEN** the index is created and no data changes

### Requirement: Select photos of the library
The library SHALL show which photos are selected and which can be, and SHALL offer to select all of them with one action.

#### Scenario: Select all
- **WHEN** a user starts to select, taps "Select all" and all photos of the source are loaded
- **THEN** all photos that match the filters are selected

#### Scenario: Too many at once
- **WHEN** a user selects more than 20,000 photos and chooses an action
- **THEN** a message says how many are possible, and no photo changes

#### Scenario: Keyboard
- **WHEN** a user presses Ctrl + A in the library
- **THEN** all photos are selected instead of the text of the page

#### Scenario: Phone
- **WHEN** photos are selected on a phone
- **THEN** adding them to a project, turning them and moving them to the trash are at the bottom of the screen, each with a text
