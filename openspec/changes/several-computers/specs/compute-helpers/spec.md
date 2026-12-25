## ADDED Requirements

### Requirement: Films and merges
Helpers SHALL be able to encode films and to merge photos, and the server SHALL do so if none is there.

#### Scenario: Film on a small server
- **WHEN** a film is made while a helper is connected
- **THEN** the helper encodes it, and the server stays fast for its users
