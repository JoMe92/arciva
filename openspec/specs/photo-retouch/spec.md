# photo-retouch Specification

## Purpose
Repair photos: remove objects, and cover places with others, without changing the file.

## Requirements

### Requirement: Clone and heal
The editor SHALL let users paint over a place to replace it with another place of the photo. Healing SHALL fit the copy to the surroundings. Repairs SHALL apply before all other edits.

#### Scenario: Source is found
- **WHEN** a user paints over a place
- **THEN** a similar place is used as the source, and the user can move it

#### Scenario: Remove a repair
- **WHEN** a user chooses a repair and deletes it
- **THEN** the photo is there as before, and other repairs stay

### Requirement: Remove objects
The editor SHALL replace a painted place with content that a model makes from the surroundings. The model SHALL run on the device, and on the server if the device cannot.

#### Scenario: Result is kept
- **WHEN** an object was removed
- **THEN** the replaced part is stored with the edits, and preview and export show the same

#### Scenario: Details
- **WHEN** the place is small compared to the photo
- **THEN** the model works with the pixels of the original, not with those of the preview

### Requirement: Remove dust
The editor SHALL find the spots that dust on the sensor leaves in a photo, and cover all of them in one step. Each spot SHALL be a repair of its own, which heals from a clean place nearby. The search SHALL run on the server of the user.

#### Scenario: Dust is found
- **WHEN** a user removes the dust of a photo
- **THEN** every spot that was found is covered and outlined on the photo, their number is shown, and one undo brings all of them back

#### Scenario: A spot is no dust
- **WHEN** a user chooses a spot and deletes it
- **THEN** only this spot is there as before, and changing the sensitivity does not cover it again

#### Scenario: Too many or too few spots
- **WHEN** a user changes the sensitivity
- **THEN** fewer or more of the spots that were found are covered, without another search

#### Scenario: A spot was missed
- **WHEN** a user paints over a place while removing dust
- **THEN** this place is healed

#### Scenario: Spots that are hardly seen
- **WHEN** a user shows faint spots
- **THEN** the photo is shown in gray with a lot of contrast, so that dust that is left is clearly seen and can be painted over; the photo and its edits do not change

#### Scenario: Search again
- **WHEN** a user searches a photo again
- **THEN** the new spots replace those of the last search, and repairs that the user painted stay

#### Scenario: No dust
- **WHEN** nothing is found
- **THEN** the editor says so and changes nothing

### Requirement: Originals stay
Repairs SHALL never change the file of a photo.

#### Scenario: Reset
- **WHEN** a user resets the edits
- **THEN** the photo is as it was imported

### Requirement: Images of edits
Images that belong to edits SHALL only be available to the owner of the photo, and SHALL be deleted when the photo is deleted for good, or a week after no edit uses them any more.

#### Scenario: Removed from a project
- **WHEN** a photo was removed from a project and comes back
- **THEN** its masks and repairs are still there
