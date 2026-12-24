## ADDED Requirements

### Requirement: One timeline
The app SHALL show the photos of the phone and those of the server in one timeline, each photo once, and SHALL say where a photo is stored.

#### Scenario: Photo in both places
- **WHEN** a photo of the phone is also on the server
- **THEN** it is shown once and marked as backed up

### Requirement: Backup in the background
The app SHALL send new photos and videos of the chosen albums to the server while it is closed, and SHALL continue after a break without sending a file twice.

#### Scenario: Connection changes
- **WHEN** the phone leaves the network during a backup and comes back later
- **THEN** the backup continues, and every file is on the server exactly once

#### Scenario: Deleted on the server
- **WHEN** a photo was deleted for good on the server and is still on the phone
- **THEN** the backup does not bring it back

### Requirement: Work without the server
The app SHALL import, show, edit and export photos without a connection, and SHALL send the changes later.

#### Scenario: Event with a memory card
- **WHEN** a user imports a card at an event, rates and edits photos, and imports the same files from a computer at home
- **THEN** every photo is on the server once, with the ratings and edits of the phone

### Requirement: Changes on two devices
No edit SHALL be lost if two devices change the same photo without a connection.

#### Scenario: Both changed the exposure
- **WHEN** both devices are connected again
- **THEN** the later edit is shown, and the other one is among the versions of the photo
