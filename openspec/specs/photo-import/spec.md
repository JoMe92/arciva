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
