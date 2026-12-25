## ADDED Requirements

### Requirement: Work without helpers
The server SHALL be able to do all work itself. Helpers SHALL only make it faster. Without one, every function SHALL work as before.

#### Scenario: Workstation is off
- **WHEN** photos are imported while no helper is connected
- **THEN** the server develops and examines them itself

#### Scenario: Workstation is switched on later
- **WHEN** a helper connects while photos still wait
- **THEN** it takes the next ones without any action of the user, and the server stops starting such work itself

### Requirement: Each work is stored once
The server SHALL hand out each piece of work to one computer at a time, for a limited time that the computer extends while it works. Only the result of the computer that holds it SHALL be stored.

#### Scenario: Power cut
- **WHEN** a helper disappears while it develops a photo
- **THEN** the photo is given to another computer within two minutes, and nobody has to do anything

#### Scenario: Computer was asleep
- **WHEN** a helper wakes up after its work was given to another computer
- **THEN** its old result is refused, and it goes on with new work

#### Scenario: Program hangs
- **WHEN** a helper still reports, but does not finish within the limit for this kind of work
- **THEN** the work is given to another computer

#### Scenario: Orderly end
- **WHEN** a helper is closed
- **THEN** it gives its work back at once

#### Scenario: Late result
- **WHEN** a helper sends a result after its photo was given to another computer
- **THEN** the result is refused, and the photo stays correct

#### Scenario: Changed in the meantime
- **WHEN** a user turns or deletes a photo while a helper works on it
- **THEN** the change of the user counts

### Requirement: The least busy helper
Helpers SHALL ask for work when they have a free place. The owner SHALL be able to choose which kinds of work a helper does.

#### Scenario: Three helpers
- **WHEN** three helpers are connected and one of them is busy with a film
- **THEN** the other two get the next photos

### Requirement: Failures
Failures of a helper SHALL NOT mark a photo as failed. Only a failure on the server itself SHALL do so. A helper that fails several times in a row SHALL get no work for a time that grows with each failure. Nothing SHALL count as done without a stored result.

#### Scenario: Broken helper
- **WHEN** one of two helpers fails with every photo
- **THEN** it gets a pause, the other one does the photos, and none is marked as failed

#### Scenario: File that crashes the program
- **WHEN** two helpers disappear while they work on the same photo
- **THEN** only the server tries this photo again

#### Scenario: Helper is there but finishes nothing
- **WHEN** work waits and no helper has finished any for five minutes
- **THEN** the server does it itself

### Requirement: Visible state
The settings SHALL show the owner the state of each helper, and for each kind of work how much waits, is in work and has failed. Failed photos SHALL be listed with a reason and SHALL be able to be tried again.

#### Scenario: Helper has a pause
- **WHEN** a helper gets no work because it failed several times
- **THEN** the settings say so, with the reason and the time of the next attempt

### Requirement: Connect a helper
Only the owner of the server SHALL be able to connect helpers, with a code that is valid once and for a short time. The owner SHALL see all helpers with their state and SHALL be able to remove them. A removed helper SHALL lose its access at once.

#### Scenario: Remove
- **WHEN** the owner removes a helper that is working
- **THEN** its next request is refused, and its work is given to another computer

#### Scenario: Another account
- **WHEN** an account that does not own the server opens the settings
- **THEN** it can neither see nor connect helpers

### Requirement: What a helper may see
A helper SHALL only be able to read files of work that it holds at this moment. It SHALL NOT get access to the database, the queue, the storage or the logins of users. It SHALL delete the files when the work is done and when it starts.

#### Scenario: Another photo
- **WHEN** a helper asks for the file of a photo that was not handed out to it
- **THEN** the request is refused

#### Scenario: Two accounts
- **WHEN** a helper examines photos of two accounts
- **THEN** each result is stored only for the account of its photo

### Requirement: Same version
A helper SHALL only get work if its version calculates the same results as the server. Otherwise, the settings SHALL say that it needs an update, and the server SHALL do the work itself.

#### Scenario: Server was updated
- **WHEN** the server has a newer version than the helper
- **THEN** the helper gets no work, and the settings say why

### Requirement: Storage not connected
Work that needs an original SHALL wait while the storage is not connected. It SHALL NOT count as failed.

#### Scenario: NAS restarts
- **WHEN** the storage disappears while a helper asks for an original
- **THEN** the photo waits and is handed out again later
