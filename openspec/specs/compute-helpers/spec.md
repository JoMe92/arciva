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

#### Scenario: Wrong answer
- **WHEN** a helper sends the fingerprint of another photo
- **THEN** both photos and their originals stay, as only fingerprints of the server count for duplicates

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

#### Scenario: Connect from the iPhone app
- **WHEN** the owner asks for a code in the app on an iPhone or iPad
- **THEN** the address shown and the copied link use the chosen server, including its port

#### Scenario: Connect from the server itself
- **WHEN** the owner opens the dialog at a loopback address
- **THEN** the address and link use an address the desktop application offers to other devices
- **AND** if none is available, the dialog explains how to check access or open Arciva at its network address before asking for a password, without changing access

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

### Requirement: Photos of an export
Helpers SHALL render the photos of an export if one is there when it begins, and the server SHALL do so otherwise. The files SHALL be the same as those of the server. An export SHALL NOT fail because of a helper.

#### Scenario: Helper disappears
- **WHEN** the only helper disappears during an export
- **THEN** the server renders what is left, and the export completes

#### Scenario: Photo with a lookup table
- **WHEN** a photo of the export has a lookup table
- **THEN** the helper gets the table together with the photo

#### Scenario: Helper cannot render a photo
- **WHEN** a helper fails with a photo or sends something that is not a picture of the chosen format
- **THEN** another computer or the server renders it

### Requirement: Films and merges
Helpers SHALL be able to make films and to merge photos to HDR or a panorama, each as one piece of work. The server SHALL do so itself if no helper is there, if none takes it within a minute, if it fails there, or if merging takes longer than 15 minutes. Films with videos or music SHALL always be made by the server, as helpers only get photos. If photos do not fit together, the reason SHALL be the same as without a helper.

#### Scenario: Film on a small server
- **WHEN** a film is made while a helper is connected
- **THEN** the helper encodes it, and the server stays fast for its users

#### Scenario: Film with music
- **WHEN** a film with music or a video is made while a helper is connected
- **THEN** the server makes it, and nothing of its sound is missing

#### Scenario: Helper disappears
- **WHEN** the helper disappears or sends something that is neither a film nor a photo
- **THEN** the server makes it, and nobody has to try again

### Requirement: Hours
The user of a helper SHALL be able to limit it to certain hours, also over midnight, and to pause it there. It SHALL finish what it has in work, and tell the server at once that others have to do the rest.

#### Scenario: End of the night
- **WHEN** the hours of a helper end while it develops a photo
- **THEN** the photo is finished and stored, and the server does the next ones

#### Scenario: Sign next to the clock
- **WHEN** a helper works on Windows while the window is closed
- **THEN** a sign next to the clock shows what it does, and its menu can pause it

### Requirement: Graphics card
A helper SHALL use its graphics card to recognise people and things, unless its user has turned that off. It SHALL try the card in another process first, compare its results with those of the processor, and use the processor if they differ, if the card is slower or if it does not answer. A model that is slower on the card SHALL stay on the processor. The window SHALL say which one is used and why.

#### Scenario: Driver crashes
- **WHEN** the driver crashes or hangs during the trial
- **THEN** the helper goes on with the processor and says so

#### Scenario: Card fails later
- **WHEN** the card fails or calculates wrong numbers during the work
- **THEN** the processor does this photo and all others, and no photo fails because of that

### Requirement: Wake a helper
The owner SHALL be able to wake a helper that is not there, if its network card is known. The server SHALL do so on its own when at least 20 photos wait that this helper may do, if the owner has allowed it for this helper, and at most every 15 minutes.

#### Scenario: Large import at night
- **WHEN** many photos wait and an allowed helper sleeps
- **THEN** the server wakes it

#### Scenario: Paused
- **WHEN** the owner has paused the helper
- **THEN** the server does not wake it on its own

#### Scenario: Network card not known
- **WHEN** the helper has never told the address of its network card
- **THEN** the page does not offer to wake it

### Requirement: As much as the computer can do
The server and its helpers SHALL decide from the processor cores and the memory how many photos they develop, import and export at the same time. A server SHALL leave half of the memory to everything else. The limits of a container SHALL count instead of those of the computer. The owner SHALL be able to set the number of imports.

#### Scenario: Raspberry Pi
- **WHEN** the server has 4 cores
- **THEN** it develops one RAW photo at a time, and imports or renders two photos

#### Scenario: Larger server
- **WHEN** the server has 16 cores and may use 24 GB of memory
- **THEN** it develops four RAW photos at a time, and imports or renders eight photos

### Requirement: Reserve render capacity before decoding
The server SHALL share its automatic limit for image rendering between full size views, exports, galleries and preview generation in the same process. It SHALL estimate working memory from the known size and processing of the photo. Reusable zoom results SHALL have separate limits on memory and time.

#### Scenario: An export is running when the user zooms
- **WHEN** a request for original pixels and more exports are waiting for rendering capacity
- **THEN** the visible region has priority and after at most three such turns the oldest waiting background photo has a turn

#### Scenario: The user leaves before a render starts
- **WHEN** the last viewer leaves while a photo waits for capacity
- **THEN** that photo gives up its place and the next eligible request can start

#### Scenario: An unusually large photo
- **WHEN** one photo would take the whole working memory budget
- **THEN** it waits for other running jobs, runs alone and returns its reservation even if the decoder fails

#### Scenario: Inspect two positions
- **WHEN** a viewer requests different parts of a large JPEG which can be decoded separately
- **THEN** the server may prepare the whole photo for further movement if it fits the cache and leaves capacity for another request
