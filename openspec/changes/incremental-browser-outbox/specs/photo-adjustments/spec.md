## ADDED Requirements

### Requirement: Incremental browser storage
When many photos wait for a connection, a change to one photo SHALL only require
a bounded part of the list to be written again. The browser SHALL preserve the
basis for conflict resolution and SHALL keep a readable copy of earlier changes
until their replacement is stored or the server has answered for them.

#### Scenario: Another edit while offline
- **WHEN** a user edits one of a thousand waiting photos and immediately reloads
- **THEN** the browser has written only a small part of the list
- **AND** all changes are present, including the latest edit with its original basis

#### Scenario: No room during recovery
- **WHEN** the browser reads changes left by an earlier page and cannot write a replacement
- **THEN** the original changes are still available after another restart

#### Scenario: A late answer from another session
- **WHEN** the user changes accounts while the server is saving a photo
- **THEN** the answer cannot change the waiting edits or their basis in the new session
