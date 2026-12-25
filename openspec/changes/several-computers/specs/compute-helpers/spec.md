## ADDED Requirements

### Requirement: Graphics card
A helper SHALL use its graphics card to recognise people and things if it has one that works, and SHALL use the processor otherwise. Its results SHALL fit to those of the processor.

#### Scenario: Graphics card fails
- **WHEN** the graphics card or its driver cannot run a model
- **THEN** the helper uses the processor for it, and no photo fails because of that

### Requirement: Wake a helper
The server SHALL be able to wake a helper that sleeps when there is much to do, if the owner has allowed it for this helper.

#### Scenario: Large import at night
- **WHEN** many photos wait and an allowed helper sleeps
- **THEN** the server wakes it
