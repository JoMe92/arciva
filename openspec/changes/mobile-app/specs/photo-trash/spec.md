## ADDED Requirements

### Requirement: Deleted files stay known
When a photo is deleted for good, the checksums of its files SHALL be kept, so that devices do not send it again on their own. A user SHALL still be able to import it. The checksums SHALL be deleted with the account.

#### Scenario: Still on a device
- **WHEN** a device asks for a file whose photo was deleted for good
- **THEN** the file is reported as deleted

#### Scenario: Imported on purpose
- **WHEN** a user imports a photo that was deleted for good
- **THEN** it is imported like a new one
