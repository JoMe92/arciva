## ADDED Requirements

### Requirement: Backup every night
The server SHALL copy its database and the masks of edits to the storage of the originals every night, SHALL check the copy before it counts, and SHALL show the owner when the last good one was made. The copy SHALL be able to be restored on another computer, also with another processor.

#### Scenario: Backup is old
- **WHEN** no good backup was made for two days
- **THEN** the page "Devices" warns the owner and says why

#### Scenario: Copy is damaged
- **WHEN** a copy does not pass the check
- **THEN** the earlier good ones stay, and it does not count

### Requirement: One server writes
Only one server SHALL write to the storage at a time. When another computer takes over, the earlier server SHALL notice it before it writes again, and SHALL accept no more changes.

#### Scenario: Old server comes back
- **WHEN** the earlier server starts after another one has taken over
- **THEN** it says so, and does not accept photos or edits
