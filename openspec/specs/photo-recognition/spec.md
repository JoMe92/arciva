# photo-recognition Specification

## Purpose
Define how the server finds people, animals and things in photos, how a user finds the same one again, and how biometric data is protected.

## Requirements

### Requirement: Recognition on the server
The system SHALL find people, animals and things in photos on the server itself or on [helpers](../compute-helpers/spec.md) that its owner has connected, and SHALL NOT send photos, parts of them or their vectors to anybody else for it. It SHALL be off until the user turns it on. Imports SHALL NOT wait for it.

#### Scenario: Import
- **WHEN** photos are imported while the recognition is on
- **THEN** they can be opened at once, and what is in them is known later without a reload

#### Scenario: Turned off
- **WHEN** a user has not turned the recognition on
- **THEN** no vectors are made of the photos of this account

### Requirement: Consent for people
Recognising people SHALL be turned on separately from things, next to a note that it creates biometric data. Turning it off SHALL delete all vectors of faces and bodies of the account, after the user has confirmed it.

#### Scenario: Turned off again
- **WHEN** a user turns the recognition of people off and confirms
- **THEN** no vector of a face or body and no name of a person of this account is left, and things are still recognised

#### Scenario: No consent
- **WHEN** a photo shows a person, and only things are turned on
- **THEN** the filter "Person" finds the photo, but nothing is stored that recognises the person

#### Scenario: Turned off while photos are looked at
- **WHEN** a user turns the recognition of people off while faces are searched, compared or named
- **THEN** none of this work is stored afterwards, and the recognition stays off

### Requirement: Filter by what is in a photo
The library and smart albums SHALL filter by kinds of things, and by named people, animals and things. Several names SHALL mean photos that show all of them. Other filters SHALL still count.

#### Scenario: Kind
- **WHEN** a user filters by bicycle
- **THEN** all photos in which a bicycle was found are shown

#### Scenario: Words
- **WHEN** a user searches for "Fahrrad", "bicycle" or a name that was given
- **THEN** the photos that show it are found, also without the AI functions

#### Scenario: RAW and JPEG
- **WHEN** a photo has a RAW and a JPEG file
- **THEN** it is analyzed once, and both files are found

#### Scenario: Two people
- **WHEN** a user filters by two names
- **THEN** only photos with both are shown

### Requirement: Where else
For each person, animal or thing found in an open photo, the system SHALL show other photos that probably show the same one, the closest first. It SHALL separate what is certain from what is only similar.

While waiting for matches, the page SHALL show that it is comparing photos. When the server returns matches only at the end, the page SHALL show an indeterminate bar and the elapsed wait in seconds. It SHALL NOT guess a percentage or time left.

#### Scenario: Waiting for matches
- **WHEN** a user opens "Where else?" or chooses "Compare with everything" and the comparison takes several seconds
- **THEN** the page names the comparison, shows the elapsed seconds without announcing every tick and replaces the progress with the result when it arrives

#### Scenario: Comparison failed
- **WHEN** the comparison fails
- **THEN** the page replaces the progress with an error and "Try again", and shows no empty result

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

#### Scenario: Compare another set
- **WHEN** a selected match is absent from the new comparison
- **THEN** the count and the next answer include only matches visible in that comparison
- **AND** while sending an answer the choice is stable, and a failure leaves it selected for a retry

### Requirement: Photos that look alike
For a photo that was looked at, the system SHALL show the photos of the account that look most like it, the closest first, without sending anything.

#### Scenario: Similar scene
- **WHEN** a user asks for photos that look like one of a foggy forest
- **THEN** the library shows other foggy forests first, and the user can go back to all photos

#### Scenario: Not looked at yet
- **WHEN** nobody looked at the photo yet
- **THEN** the function is not offered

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

#### Scenario: An update to People and things fails
- **WHEN** a refresh fails after a list has been shown
- **THEN** the last available entries and their visibility switch remain usable alongside the retry, without an invitation to start over

#### Scenario: Every person and thing is hidden
- **WHEN** a user opens People and things with all entries hidden, even if recognition is off
- **THEN** the page explains that the entries are hidden, without showing their names or pictures
- **AND** the user can show and hide them with one toggle that keeps keyboard focus and leaves the saved choices unchanged
- **AND** each hidden entry says it is hidden both in the caption and in the accessible name of the link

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

### Requirement: Correct a person
Each person, animal and thing SHALL have a page with all its photos. What nobody confirmed SHALL come first, the least certain at the top. The user SHALL be able to select several photos and say that they belong there, do not belong there, or show somebody else.

#### Scenario: Wrong photos
- **WHEN** a user opens a person, selects photos of others and chooses "Not this person"
- **THEN** they leave the person at once, and the photos themselves stay in the library

#### Scenario: Name for a group
- **WHEN** a user names a group in which nothing is confirmed
- **THEN** the face shown for the group counts as confirmed, and other faces like it join

#### Scenario: Unknown faces
- **WHEN** clear faces belong to nobody
- **THEN** the user finds them on a page of their own, and can give several of them a name at once

#### Scenario: More faces fail to load
- **WHEN** a user selects a face and the next page fails to load
- **THEN** the previous faces and their selection remain visible and retry asks for the missing page

### Requirement: Ask about similar groups
The system SHALL ask whether two groups are the same person if their faces are similar and they are not together in photos. It SHALL never join them by itself.

#### Scenario: Yes
- **WHEN** the user says that both are the same
- **THEN** they become one, the name stays, and the two faces shown are examples from then on

#### Scenario: No
- **WHEN** the user says that they are not
- **THEN** this is not asked again

### Requirement: Mark by hand
The user SHALL be able to mark a thing that was not found, and to use it like all others.

#### Scenario: Unknown thing
- **WHEN** a user marks a sculpture that was not found, and asks where else it is
- **THEN** other photos of it can be found

### Requirement: Names stay in the library
Names of people and things and their vectors SHALL NOT be in exports, shared galleries, project backups or logs. Vectors SHALL NOT be in requests to an AI. Names SHALL only be in what the assistant is told, and only while the user allows it; this is off until the user turns it on in the settings, where the page says to whom the names go. Deleting a photo for good SHALL delete what was found in it, unless its other file stays.

#### Scenario: Shared gallery
- **WHEN** a user shares a photo of a named person
- **THEN** visitors do not see the name

#### Scenario: Assistant without names
- **WHEN** a user has not turned on that the assistant learns the names
- **THEN** it can still find other photos of somebody in a photo, and only learns that the person has a name

### Requirement: Graphics card
The worker of a server SHALL recognise people and things on a graphics card if there is one that passes the trial of the [helpers](../compute-helpers/spec.md), unless `USE_GRAPHICS_CARD` turns it off. The settings SHALL say which card is used.

#### Scenario: No card
- **WHEN** there is no graphics card, or it is slower or calculates something else
- **THEN** the processor does the work, and no photo fails

#### Scenario: Driver ends the program
- **WHEN** the worker has ended three times in a row while the card was calculating
- **THEN** the card is not used any more

### Requirement: Accounts stay separate
Things, names and vectors SHALL only be visible to and compared within the account they belong to.

#### Scenario: Two accounts
- **WHEN** two accounts have the same photo and one names a person in it
- **THEN** the other account does not see the name
