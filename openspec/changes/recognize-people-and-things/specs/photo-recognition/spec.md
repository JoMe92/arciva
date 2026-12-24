## ADDED Requirements

### Requirement: Recognition on the server
The system SHALL find people, animals and things in photos on the server itself, and SHALL NOT send photos, parts of them or their vectors anywhere for it. It SHALL be off until the user turns it on. Imports SHALL NOT wait for it.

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
- **THEN** no vector of a face or body of this account is left, and things are still recognised

### Requirement: Filter by what is in a photo
The library and smart albums SHALL filter by kinds of things, and by named people, animals and things. Several names SHALL mean photos that show all of them. Other filters SHALL still count.

#### Scenario: Kind
- **WHEN** a user filters by bicycle
- **THEN** all photos in which a bicycle was found are shown

#### Scenario: Two people
- **WHEN** a user filters by two names
- **THEN** only photos with both are shown

### Requirement: Where else
For each person, animal or thing found in an open photo, the system SHALL show other photos that probably show the same one, the closest first. It SHALL separate what is certain from what is only similar.

#### Scenario: Same car
- **WHEN** a user chooses the car in a photo and asks where else it is
- **THEN** photos with this car come before photos with other cars

#### Scenario: Nothing found
- **WHEN** nothing is close enough
- **THEN** the user learns this, and can still see similar ones

### Requirement: The user decides who and which
The system SHALL group faces by itself, and SHALL only suggest which photos show the same thing. Confirmed and refused assignments SHALL never be changed by the system, also after a change of the model.

#### Scenario: Refused
- **WHEN** a user says that a photo does not show this person
- **THEN** the photo is not suggested for this person again

### Requirement: Mark by hand
The user SHALL be able to mark a thing that was not found, and to use it like all others.

#### Scenario: Unknown thing
- **WHEN** a user marks a sculpture that was not found, and asks where else it is
- **THEN** other photos of it can be found

### Requirement: Accounts stay separate
Things, names and vectors SHALL only be visible to and compared within the account they belong to.

#### Scenario: Two accounts
- **WHEN** two accounts have the same photo and one names a person in it
- **THEN** the other account does not see the name
