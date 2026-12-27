## MODIFIED Requirements

### Requirement: Similar photos
The library SHALL lead to a page that shows groups of photos that show nearly the same, the newest first, and SHALL suggest one photo of each group. It SHALL NOT remove or mark photos on its own.

Photos SHALL be compared in the background, each photo once, and the result SHALL be kept, also over a restart of the server. Opening the page SHALL NOT start a comparison. While photos wait, the page SHALL say how many of them are compared, and SHALL show the groups found so far.

#### Scenario: Several shots of a scene
- **WHEN** the library has several shots of one scene
- **THEN** they form one group, and photos of other scenes are not in it

#### Scenario: RAW and JPEG
- **WHEN** a shot has a RAW and a JPEG file
- **THEN** both count as one photo, and go to the trash together

#### Scenario: Exported photo
- **WHEN** an export looks like its original
- **THEN** they form no group, so that the original is not suggested for the trash

#### Scenario: Keep the best
- **WHEN** a user chooses "Mark the others" and moves the marked photos to the trash
- **THEN** only the suggested photo stays, and one step brings the others back

#### Scenario: All of them stay
- **WHEN** a user chooses "Keep all" for a group
- **THEN** the group does not appear again until another photo joins it, on every device, and one step brings it back

#### Scenario: Many groups
- **WHEN** there are more groups than are shown
- **THEN** a button shows more of them, without finishing the first ones

#### Scenario: Nothing similar
- **WHEN** all photos are compared and none are similar
- **THEN** the page says so and leads back to the library

#### Scenario: Still comparing
- **WHEN** a user opens the page while 1,200 of 4,000 photos are compared
- **THEN** the page says "1,200 of 4,000 photos compared" with a bar, shows the groups found so far, and brings itself up to date

#### Scenario: New photos
- **WHEN** 100 photos are imported into a library of 20,000 compared photos
- **THEN** only the 100 are compared with the others, and the groups of the others stay

#### Scenario: Large library on a Raspberry Pi 5
- **WHEN** a user opens the page for a library with 20,000 photos on a Raspberry Pi 5 that has no other work, whether or not they are compared
- **THEN** the page answers within one second

#### Scenario: Another account
- **WHEN** two accounts have photos of the same scene
- **THEN** neither sees a group or a number of the other
