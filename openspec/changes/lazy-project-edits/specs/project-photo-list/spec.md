## ADDED Requirements

### Requirement: Load slider values on demand

The workspace SHALL keep the compact edits of the complete project and expand them
for the open photo, the photos being drawn and their neighbours, or when an action
needs them. Reuse of expanded values SHALL be bounded independently of list length.
Eviction MUST NOT discard an edit, its conflict base or an undo step.

#### Scenario: An edited photo at the end of the project

- **WHEN** a project of 50,000 files opens and a user jumps to the last photo
- **THEN** the grid and the open photo have the right crop and edits without expanding
  the slider values of all intervening photos

#### Scenario: Apply a change beyond the visible window

- **WHEN** a selection larger than the cache gets a new exposure
- **THEN** each photo keeps its own framing, repairs and layers, and one undo restores
  the whole selection

#### Scenario: Resume with a change waiting for the server

- **WHEN** the workspace opens a kept project with changes still waiting for this account
- **THEN** these edits take precedence over the kept recipes, including a reset, and
  the server can still resolve a conflict against the original base
