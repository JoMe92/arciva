## ADDED Requirements

### Requirement: Similar photos
The library SHALL lead to a page that shows groups of photos that show nearly the same, the newest first, and SHALL suggest one photo of each group. It SHALL NOT remove or mark photos on its own.

#### Scenario: Several shots of a scene
- **WHEN** the library has several shots of one scene
- **THEN** they form one group, and photos of other scenes are not in it

#### Scenario: RAW and JPEG
- **WHEN** a shot has a RAW and a JPEG file
- **THEN** both count as one photo, and go to the trash together

#### Scenario: Keep the best
- **WHEN** a user chooses "Keep only the best" and moves the marked photos to the trash
- **THEN** only the suggested photo stays, and one step brings the others back

#### Scenario: Nothing similar
- **WHEN** no photos are similar
- **THEN** the page says so and leads back to the library

### Requirement: Look closely at similar photos
A photo of a group SHALL open in a large view that steps through the shots of the group and keeps the magnified place.

#### Scenario: Same detail
- **WHEN** a user magnifies a detail and goes to the next shot
- **THEN** the same place is shown at the same size

#### Scenario: Back on a phone
- **WHEN** a user uses the back gesture in the large view
- **THEN** the groups are shown with the marks as they were
