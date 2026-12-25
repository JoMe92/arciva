# compute-helpers Specification

## Purpose
Define how other computers take work off the server, how the owner connects and watches them, and why no photo is lost when one of them fails.

## Requirements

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
The page "Devices" SHALL show the owner where the photos are, the server and each helper with its state, and for each kind of work how much is left, is done today and has failed. The state SHALL be a word and not only a colour, and whatever needs attention SHALL have a sentence that says what helps. Failed photos SHALL be able to be tried again. Names of photos SHALL only be shown for the account of the owner.

#### Scenario: Helper has a pause
- **WHEN** a helper gets no work because it failed several times
- **THEN** the page says so, with the last failure and the time of the next attempt

#### Scenario: Photo of another account failed
- **WHEN** a photo of another account could not be developed
- **THEN** the owner sees that one photo failed, but not its name

#### Scenario: On a phone
- **WHEN** the page is opened on a phone
- **THEN** all devices are below each other, and everything can be changed there as well

### Requirement: This computer as a helper
The desktop application SHALL let its owner connect this computer to another server with the address and the code, or with a link that has both. Helping SHALL go on while the window is closed, and SHALL start with the computer if the user wants it. It SHALL be able to be stopped at the helper as well as at the server.

#### Scenario: Paste the link
- **WHEN** the user pastes the link of the server into the field for the address
- **THEN** address and code are filled in

#### Scenario: Server not there
- **WHEN** the server does not answer
- **THEN** the helper tries again with growing pauses of up to a minute, and says so in its window

#### Scenario: End while the server is off
- **WHEN** the user ends the connection and the server does not answer
- **THEN** the computer stops helping, and the page asks to remove it at the server too

#### Scenario: Another server at the address
- **WHEN** another server answers at the known address
- **THEN** the helper does not send its login

### Requirement: Connect a helper
Only the owner of the server SHALL be able to connect helpers, with a code that is valid once and for 10 minutes. The own password SHALL be asked for before the code is shown. The owner SHALL see all helpers with their state and SHALL be able to remove them. A removed helper SHALL lose its access at once.

#### Scenario: Remove
- **WHEN** the owner removes a helper that is working
- **THEN** its next request is refused, and its work is given to another computer

#### Scenario: Another account
- **WHEN** an account that does not own the server opens the page
- **THEN** it only sees where it is logged in itself, and can neither see nor connect helpers

### Requirement: What a helper may see
A helper SHALL only be able to read files of work that it holds at this moment. It SHALL NOT get access to the database, the queue, the storage or the logins of users. It SHALL delete the files when the work is done and when it starts.

#### Scenario: Another photo
- **WHEN** a helper asks for the file of a photo that was not handed out to it
- **THEN** the request is refused

#### Scenario: Two accounts
- **WHEN** a helper examines photos of two accounts
- **THEN** each result is stored only for the account of its photo

### Requirement: Same version
A helper SHALL only get work if its version calculates the same results as the server. Otherwise, the page SHALL say that it needs an update, and the server SHALL do the work itself.

#### Scenario: Server was updated
- **WHEN** the server has a newer version than the helper
- **THEN** the helper gets no work, and the page says why

### Requirement: Storage not connected
Work that needs an original SHALL wait while the storage is not connected. It SHALL NOT count as failed.

#### Scenario: NAS restarts
- **WHEN** the storage disappears while a helper asks for an original
- **THEN** the photo waits and is handed out again later
