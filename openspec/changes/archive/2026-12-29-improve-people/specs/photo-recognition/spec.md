## MODIFIED Requirements

### Requirement: Where else
For each person, animal or thing found in an open photo, the system SHALL show other photos that probably show the same one, the closest first. It SHALL separate what is certain from what is only similar.

#### Scenario: Same car
- **WHEN** a user chooses the car in a photo and asks where else it is
- **THEN** photos with this car come before photos with other cars

#### Scenario: Clothes at two events
- **WHEN** the user asks where else a person appears
- **THEN** clothing can suggest a similar photo only when both shots have a body and their capture times are known and at most six hours apart
- **AND** this limit applies to each confirmed or refused example separately, while faces can match across years

#### Scenario: Nothing found
- **WHEN** nothing is close enough
- **THEN** the user learns this, and can still see similar ones

### Requirement: The user decides who and which
The system SHALL group faces by itself, and SHALL only suggest which photos show the same thing. Confirmed and refused assignments SHALL never be changed by the system, also after a change of the model.

#### Scenario: Refused
- **WHEN** a user says that a photo does not show this person
- **THEN** the photo is not suggested for this person again

#### Scenario: New face
- **WHEN** clear faces in three separate photos each resemble both others and fit nobody known
- **THEN** they become a group without a name, which the user can name, hide or let the system forget

#### Scenario: Ambiguous face
- **WHEN** a face fits two known people equally well within the precision of the stored vectors
- **THEN** it stays unassigned and cannot start another group with either person's photos

#### Scenario: Several photos at the same time
- **WHEN** the server and helpers bring photos of the same new face at the same time
- **THEN** they become one group

#### Scenario: A queue of photos
- **WHEN** several photos of one account await comparison
- **THEN** the server can compare them together, checking known people before starting a new group
- **AND** finishing a comparison leaves any newer request for the same photo pending

#### Scenario: Interrupted
- **WHEN** the server ends after the faces of a photo were stored, and before they were compared
- **THEN** they are compared within half an hour after the next start

#### Scenario: One face in front of two people
- **WHEN** a face lies in the place of two people
- **THEN** it belongs to the one it fits best, and nobody else in the photo gets it

#### Scenario: A second face in the same crop
- **WHEN** a closer look finds both a neighbour's face and a face that fits the person being checked
- **THEN** the neighbour keeps their face and the other person gets the best remaining match

#### Scenario: Close to a later photo only
- **WHEN** a face was close to nobody, and a photo joins that connects it to a person
- **THEN** it joins this person as well, unless the user refused it

#### Scenario: Found in a better way
- **WHEN** a new version finds people in a better way
- **THEN** the settings offer to look at the older photos again, and only assignments by the system may change

#### Scenario: Large group
- **WHEN** a group has hundreds of faces, also some of other people
- **THEN** a new face is compared with at most 60 of them, those the user confirmed first, so that the group does not take in more and more strangers
- **AND** the examples make room for different confirmed views among many nearly identical shots

#### Scenario: Similar to a refused face
- **WHEN** a user says that a face is not this person
- **THEN** other faces of this person that nobody confirmed and that are closer to the refused one leave as well, the user learns how many, and no later face like it joins

#### Scenario: Groups of an earlier version
- **WHEN** a new version groups faces in a better way
- **THEN** the server makes the groups anew by itself without looking at the photos again, and names, answers and hidden people stay

#### Scenario: Two with one name
- **WHEN** a user gives a person the name of another person
- **THEN** both become one

#### Scenario: Looked at again
- **WHEN** a photo is analyzed again
- **THEN** names, answers and removed things stay as they were
- **AND** when only people need another look, current findings for the whole photo, animals and things are reused

#### Scenario: A refused face is missed
- **WHEN** a new scan misses a face that the user said was someone else
- **THEN** the refusal still counts against similar faces and the missing detection cannot start or join a group
- **AND** when the face is found again it keeps the refusal even if its body is framed differently
