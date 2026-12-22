# photo-import Specification

## Purpose
Fast imports that keep every photo and only merge exact duplicates.

## Requirements

### Requirement: Single decode import
The import SHALL derive size, fingerprint and all derivatives from one decode in native code.

#### Scenario: Import a photo
- **WHEN** a photo is imported
- **THEN** its size, fingerprint, thumbnails and preview are stored

### Requirement: No loss of similar photos
Two photos SHALL only be merged when their files or their decoded pixels are identical.

#### Scenario: Burst
- **WHEN** two nearly identical shots are imported
- **THEN** both are kept

#### Scenario: Same photo with different metadata
- **WHEN** a copy that differs only in metadata is imported
- **THEN** it is recognised as a duplicate

### Requirement: Same photo in several accounts
Every account SHALL be able to import a photo regardless of the photos of other accounts. Files of one account MUST NOT be shared with another account.

#### Scenario: Second account
- **WHEN** an account imports a photo that another account already has
- **THEN** the import finishes, and both accounts have their own files

#### Scenario: Repeated import
- **WHEN** the second account imports the same photo again
- **THEN** it is recognised as a duplicate of its own photo
