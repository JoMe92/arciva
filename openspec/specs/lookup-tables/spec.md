# lookup-tables Specification

## Purpose
Lookup tables (LUTs) as an edit of all photos: imported, or made in Arciva.

## Requirements

### Requirement: A lookup table is an edit
Users SHALL be able to choose one of their lookup tables for a photo, with a strength. It SHALL be applied after the other colors, and SHALL be saved, undone, reset, copied, backed up and exported like the other edits.

#### Scenario: Export
- **WHEN** a photo with a lookup table is exported
- **THEN** the exported picture has the colors that the editor shows

#### Scenario: Deleted table
- **WHEN** a table is deleted that photos use
- **THEN** these photos stay as they are, and the tool still shows it for them

### Requirement: Import
Users SHALL be able to import `.cube` and `.3dl` files and HaldCLUT pictures. A file that is no lookup table SHALL be refused with the reason, and SHALL NOT stop the others.

#### Scenario: Several files
- **WHEN** one of three files is damaged
- **THEN** the other two are imported, and the message names the third

#### Scenario: Same file again
- **WHEN** a table is imported that the user already has
- **THEN** it is listed once

### Requirement: Make a table
Users SHALL be able to make a table of the tones and colors of a photo's edits, and of a film profile. Edits that differ from place to place MUST NOT become part of it, and the tool SHALL say so.

#### Scenario: Edits with a vignette
- **WHEN** a photo has an exposure and a vignette, and the user makes a table of it
- **THEN** the table contains the exposure only

### Requirement: Own tables
Tables SHALL belong to one account, and MUST NOT be listed or changed by others. Users SHALL be able to rename, delete and download (`.cube`) them.

#### Scenario: Backup in another account
- **WHEN** a project is restored in another account
- **THEN** its photos have the colors of their lookup tables

### Requirement: Space
Tables that were deleted and that no edits use SHALL be removed from the disk, but not in the first week after they were last added.

#### Scenario: Photo in the trash
- **WHEN** only a photo in the trash uses a deleted table
- **THEN** the table is kept
