## ADDED Requirements

### Requirement: What the backup of a phone says with an upload
The begin of an upload SHALL take from the backup of a phone: that the file comes from the gallery of a phone, the ID that the phone gave the photo, its stars, flag and label, and that edits follow. The answer SHALL name the ID that counts. The server SHALL keep the stars, flag and label with the photo in its project at once. A file that the account already has SHALL keep its origin, and the answer SHALL name the photo that exists. An ID that another account has SHALL be refused.

#### Scenario: New photo with stars
- **WHEN** the backup begins the upload of a new file with an ID of the phone and five stars
- **THEN** the answer names this ID, and the photo has the stars as soon as it has arrived

#### Scenario: File from a computer
- **WHEN** the backup begins the upload of a file that the account already has from a computer
- **THEN** the answer names the ID of the photo that exists, and its origin stays as it was

#### Scenario: Started again
- **WHEN** the backup begins the same upload again with the same ID
- **THEN** it is the same upload, and no second photo exists

#### Scenario: ID of another account
- **WHEN** the ID that the phone sends belongs to a photo of another account
- **THEN** the upload is refused, and the photo of the other account is not changed

#### Scenario: Edits follow
- **WHEN** an upload says that edits follow
- **THEN** the photo gets no suggested deletion until the edits have arrived

### Requirement: Mark photos that were backed up before
The server SHALL take a list of photos by ID and checksum, and SHALL mark as phone photos those that belong to the account and have this checksum. It SHALL NOT mark a photo whose mark a user has removed by hand.

#### Scenario: After the update of the app
- **WHEN** the app sends the photos that it backed up before
- **THEN** they are marked as phone photos, and no file is sent again

#### Scenario: Photo of another account
- **WHEN** the list names the ID of a photo of another account
- **THEN** this photo is not marked

#### Scenario: Unmarked by hand
- **WHEN** a user has removed the mark of a photo, and the app sends the list again
- **THEN** the photo stays unmarked
