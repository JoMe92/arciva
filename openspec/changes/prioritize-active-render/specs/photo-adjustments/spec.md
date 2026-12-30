## ADDED Requirements

### Requirement: Priority for the open photo
An open photo that is ready to render SHALL have priority over waiting tiles.
Loading a different source, mask or colour table MUST NOT occupy the renderer.
Ready tiles SHALL still advance while the slider moves.

#### Scenario: Slow patch
- **WHEN** a tile waits for a patch and the user adjusts another photo
- **THEN** the open photo can show the change before the patch arrives

#### Scenario: Slider moves while the renderer is busy
- **WHEN** several positions of a slider are waiting for the same view
- **THEN** only the latest position needs a render and releasing the slider gives the full preview

#### Scenario: Leave a view
- **WHEN** two views need the same file and one closes
- **THEN** the other view still gets the file and leaving both cancels outstanding work

#### Scenario: Return with another account
- **WHEN** another account opens a photo at the same address
- **THEN** the previous account's preview and inputs are not reused
