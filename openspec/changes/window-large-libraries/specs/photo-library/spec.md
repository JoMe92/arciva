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
- **THEN** the first photos are shown within about a second
- **AND** when both sides support direct jumps, the unfiltered server library with newest photos first and pairs shown separately loads only windows near the destination
- **AND** otherwise the remaining positions follow in one compact request

#### Scenario: Positions change
- **WHEN** a photo is imported, deleted or moved in the order between two requests
- **THEN** the client never combines positions from different revisions or accounts

#### Scenario: Return to a photo by ID
- **WHEN** a photo is found by ID in a library with a directory
- **THEN** the server identifies its block by date and ID and locates it within that block

#### Scenario: Score updates during navigation
- **WHEN** an AI score changes while the visible order remains the same
- **THEN** the directory stays valid and the next request uses the new scores for suggested picks

#### Scenario: Select over a gap
- **WHEN** a range or all photos are selected with windows missing
- **THEN** the selection includes every matching photo or stops if its scope cannot be verified

#### Scenario: A short selection over a gap
- **WHEN** a range of up to 256 photos crosses a gap in a large library with direct jumps
- **THEN** one window can resolve it without downloading all other photos

#### Scenario: Covers and trash
- **WHEN** a user opens the overview of projects or the trash
- **THEN** the server finds the chosen covers, the picks and the deleted photos without reading all others

#### Scenario: Update of a large library
- **WHEN** a new version adds an index to a library that has statistics of its tables
- **THEN** the index gets its statistics with the update, so that no list becomes slower

#### Scenario: Scroll through a grid
- **WHEN** a user scrolls through the library or a project
- **THEN** only tiles that come near the screen are rendered, and those that are there already stay as they are

#### Scenario: Photos of a very long list
- **WHEN** a user jumps to photos in a list that was loaded without details
- **THEN** names, pictures and projects are only loaded for the photos on the screen, and the tiles show their date until then

#### Scenario: Photos by their stars in a large library
- **WHEN** a client counts or lists the photos with four stars and up of 60,000 photos on a Raspberry Pi 5, also before the database has counted anything
- **THEN** the number and each page arrive within three seconds

#### Scenario: Statistics of the database
- **WHEN** any table has grown or shrunk a lot since the database counted its rows, such as the links to projects or what the AI says about the photos, or a week has passed
- **THEN** the worker lets it count again, so that it keeps choosing the right index

#### Scenario: Statistics during a large import
- **WHEN** another 1,000 photos have been imported
- **THEN** the worker looks at the tables again before it goes on with the photos that wait

#### Scenario: Update of an existing installation
- **WHEN** a version with a new index starts with an older database
- **THEN** the index is created and no data changes
