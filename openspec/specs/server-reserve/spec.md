# server-reserve Specification

## Purpose
Define how the database is kept safe from the loss of the server, and how another computer takes over without two servers writing at once.

## Requirements

### Requirement: Backup every night
The server SHALL copy its database, the masks of edits and the lookup tables to the drive with the originals every night, or to a chosen folder. On another disk than that of the server, they SHALL include the music of films. The server SHALL check the copy before it counts, and SHALL show the owner when the last good one was made. The copy SHALL be able to be restored on another computer, also with another processor or another kind of database. Earlier copies SHALL become fewer with their age.

#### Scenario: Backup is old
- **WHEN** no good backup was made for two days
- **THEN** the page "Devices" warns the owner and says why

#### Scenario: An import takes days
- **WHEN** a backup is due while photos are imported
- **THEN** it waits for a pause, but not once two backups are missing

#### Scenario: Copy is damaged
- **WHEN** a copy does not pass the check
- **THEN** the earlier good ones stay, and it does not count

#### Scenario: Drive is gone
- **WHEN** a backup is due while its drive is not connected
- **THEN** nothing is written to the disk behind the folder, and the owner sees the reason

#### Scenario: Same disk
- **WHEN** the backups are on the disk of the server
- **THEN** the page says that they would be lost together, and there is no second copy of music

#### Scenario: Film with music
- **WHEN** another computer takes over from a backup on another disk
- **THEN** the films have their music, and music that was deleted before the backup does not come back

### Requirement: Take over
Another computer SHALL be able to go on with the last backup by one command. It SHALL change nothing if the backup is damaged, from a newer version, or if the drive with the originals is not connected. It SHALL replace existing accounts only if asked to, and keep a copy of them. Previews SHALL be made again.

#### Scenario: Photos after the backup
- **WHEN** photos were imported after the last backup and their files are on the drive
- **THEN** they are imported again into the account whose folder they are in

#### Scenario: Missing originals
- **WHEN** the backup knows photos whose files are not on the drive
- **THEN** the command names them

### Requirement: One server writes
Only one server SHALL write to the storage at a time. When another computer takes over, the earlier server SHALL notice it before it writes again, and SHALL accept no more changes, also while the drive is gone.

#### Scenario: Old server comes back
- **WHEN** the earlier server starts after another one has taken over
- **THEN** it says so, and does not accept photos or edits
