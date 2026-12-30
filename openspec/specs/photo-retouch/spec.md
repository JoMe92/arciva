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

### Requirement: Marks of repairs
Every repair, dust spot and source SHALL have a target of at least 44 × 44 screen pixels. Users SHALL be able to focus the source and move it with the arrow keys as well as by dragging.

#### Scenario: A small spot
- **WHEN** a dust spot is smaller than its target
- **THEN** the outline follows the spot and tapping within the target selects the repair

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

### Requirement: Waiting at the place
While something is removed, healed or copied, an object is found, or dust is searched, the photo SHALL show what is worked on and say beside it what happens. The message SHALL lie in the visible part of the photo, SHALL not cover the place where there is other room, and SHALL be announced to screen readers.

#### Scenario: Something is removed
- **WHEN** a user has painted over something
- **THEN** the painted place stays marked until the result is there, and a message beside it says what happens and for how many seconds, with "Cancel"

#### Scenario: A model is loaded
- **WHEN** the device loads a model for the first time
- **THEN** the message has a bar with the part that is loaded

#### Scenario: Cancel
- **WHEN** a user presses "Cancel" or Escape while something is worked on
- **THEN** the device or the server stops the work, the photo stays as it was, a late result is not used, and the photo has the focus

#### Scenario: Another photo
- **WHEN** a user opens another photo while something is worked on
- **THEN** the work ends in the same way

#### Scenario: It fails
- **WHEN** the work fails
- **THEN** a message at the same place says what failed and offers to try it again

### Requirement: Prepared models
When a user opens a tool that removes or finds objects, the editor SHALL load its model, and look at the photo before an object is tapped. This SHALL end when the tool is closed. A server that looks for the browser SHALL keep what it saw in the last 20 photos, also over a restart, and delete it with the photo. With mobile data that is limited, no model SHALL be loaded.

#### Scenario: First object
- **WHEN** a user opens the tool, looks for an object and taps it
- **THEN** the time since the tool was opened counts towards finding it

#### Scenario: Same photo on another day
- **WHEN** a server has looked at a photo, and a user looks for an object in it again after a restart
- **THEN** the server does not look at the photo again, and finds the same object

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
