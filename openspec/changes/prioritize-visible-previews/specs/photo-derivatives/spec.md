## ADDED Requirements

### Requirement: Zoom reserve in the direction of movement
The viewer SHALL request only a small border on first zoom, after a jump or on
a limited connection. It SHALL keep screen resolution throughout the visible
area and may extend the border in the direction of a pan.

#### Scenario: Check focus
- **WHEN** a user zooms to 100 percent in the centre of a large photo
- **THEN** the first region includes every visible pixel with about five percent extra on each side

#### Scenario: Pan on a fast connection
- **WHEN** a user moves right within the same magnification
- **THEN** the next region can include more pixels on the right so another small step needs no request
