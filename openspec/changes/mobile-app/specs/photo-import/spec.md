## ADDED Requirements

### Requirement: Send only what is missing
A device SHALL be able to ask with the SHA-256 checksums of its files which of them the account already has. The answer SHALL tell new, present, trashed and deleted files apart. A file whose upload broke off, or whose original is lost, SHALL count as new. Nothing SHALL be told about the files of other accounts.

#### Scenario: The same files again
- **WHEN** a device asks for the files of an event that were imported from another device
- **THEN** all of them are present, with the photo each one belongs to

#### Scenario: Copy with other metadata
- **WHEN** a file was merged into a photo with the same pixels
- **THEN** it is present, too

#### Scenario: File of another account
- **WHEN** only another account has a file
- **THEN** it is new
