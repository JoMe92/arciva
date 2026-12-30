## ADDED Requirements

### Requirement: Bounded preview work
The grid SHALL choose derivatives by their real width and the size of the
displayed photo. It SHALL limit pixels being decoded separately from transfers
and bound the addresses it remembers for the current account.

#### Scenario: Portrait in a square
- **WHEN** the same portrait is shown whole and filling a square
- **THEN** the whole portrait needs fewer pixels across than the one cropped to fill it

#### Scenario: Return after a jump
- **WHEN** several pictures arrive together while the list moves
- **THEN** the next available decode capacity goes to tiles still on screen before the reserve

#### Scenario: Another account
- **WHEN** another person signs in on the same device
- **THEN** no photo address remembered for the previous account counts as already shown
