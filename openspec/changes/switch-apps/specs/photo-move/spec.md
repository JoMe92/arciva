## ADDED Requirements

### Requirement: Offer to switch
The system SHALL offer to bring photos from another app to accounts without projects or photos, and in the settings. It SHALL show the steps for the app the user comes from.

#### Scenario: New account
- **WHEN** a user opens the start page of an account without projects and photos for the first time on a device
- **THEN** the user is asked which app they come from, and can skip it

#### Scenario: Question was skipped
- **WHEN** the user opens the start page again, still without projects
- **THEN** the question does not come back, but the start page and the settings offer to switch

### Requirement: Reading catalogs
The system SHALL read catalogs of Lightroom Classic and Capture One in the background, and SHALL show what they contain and what cannot be brought over before photos are uploaded. It MUST NOT run code in a catalog, and SHALL delete the file afterwards.

#### Scenario: Catalog of Lightroom Classic
- **WHEN** a user chooses a catalog
- **THEN** the numbers of photos, albums, ratings and edits are shown, and the folders the photos are in

#### Scenario: Other file
- **WHEN** the file is a ZIP file, damaged or no catalog
- **THEN** the user learns why it cannot be read, and can still bring the photos alone

#### Scenario: Catalog of another account
- **WHEN** a user asks for a catalog of another account
- **THEN** it is reported as not found

### Requirement: Finding photos of a catalog
The system SHALL recognise photos by their names and the folders around them, even if they were moved to another disk. It MUST NOT guess between photos that cannot be told apart.

#### Scenario: Photos on another disk
- **WHEN** the catalog names another disk or system than the chosen folder
- **THEN** the photos are found

#### Scenario: Same name in several folders
- **WHEN** two photos have the same name and the chosen folder does not tell them apart
- **THEN** the user learns how many there are and is asked to choose a folder above

### Requirement: Ratings, keywords and albums
The system SHALL bring ratings, flags, color labels, keywords and captions along. Albums SHALL become projects. A label that Arciva lacks SHALL become a keyword.

#### Scenario: Photo in an album
- **WHEN** a rated photo is in an album
- **THEN** it is in a project with the name of the album and has its rating there

#### Scenario: Rated photo without album
- **WHEN** a photo is rated or edited, but in no album
- **THEN** it is in a project named after the app and the year

### Requirement: Translated edits
The system SHALL translate exposure, white balance, colors, tone curves, effects and crop into its own adjustments. Settings that the other app gives to every photo MUST NOT count as edits.

#### Scenario: Cropped photo
- **WHEN** a photo is cropped, straightened and turned in the other app
- **THEN** the same part of it is visible in Arciva, the same way up

#### Scenario: Exported photo
- **WHEN** a file says that its settings are applied already
- **THEN** they are not applied a second time

### Requirement: Work in Arciva is kept
The system MUST NOT replace ratings and edits made in Arciva, and SHALL be able to continue an interrupted move.

#### Scenario: Second try
- **WHEN** a user brings the same catalog and folder again
- **THEN** photos that have arrived are left out, and no project is made twice

#### Scenario: Photo that is already in the library
- **WHEN** the library has the photo without a rating in that project
- **THEN** it gets the rating and edits of the other app, and is not stored twice
