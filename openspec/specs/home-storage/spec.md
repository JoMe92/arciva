# home-storage Specification

## Purpose
Define how a server keeps its originals at another place, such as a NAS at home, why no photo is lost on the way, and what a server that was taken over cannot do there.

## Requirements

### Requirement: Originals at home, server elsewhere
A server SHALL be able to keep its originals on a storage that a program at another place, the storage agent, reaches for it. All connections SHALL start at the agent. The server SHALL stay the only one that changes the database.

#### Scenario: Nothing is open at home
- **WHEN** the agent runs behind a router that lets no connection in
- **THEN** originals are stored, read and put aside

#### Scenario: Home offline
- **WHEN** the agent does not answer
- **THEN** library, search, ratings, galleries and uploads work, and full size and exports say since when the storage is away

#### Scenario: Server without an agent
- **WHEN** no agent is connected
- **THEN** originals are in a folder of the server, as before

### Requirement: An original is never in no place
The server SHALL delete its copy of an original only while the storage is connected, and only after the agent has confirmed name, size and SHA-256 of the file it has read again within the last day. A new photo SHALL NOT get a name that a file at home still has. The interface SHALL show which photos are not at home yet.

#### Scenario: Interrupted
- **WHEN** the connection or one of the programs ends during a transfer
- **THEN** it continues later, and the photo exists once at home

#### Scenario: The folder at home comes from an older copy
- **WHEN** a storage is replaced, and its folder lacks photos
- **THEN** the server keeps its copies until each file was read again, and sends the missing ones

#### Scenario: Deleted and imported again
- **WHEN** a photo is deleted for good and imported again, before the old file was put aside at home
- **THEN** the new one gets another name, and stays

#### Scenario: The cloud is nearly full
- **WHEN** the agent was away for long and little space is left
- **THEN** new uploads are refused, and no photo that has not arrived is deleted

#### Scenario: Erasing the card
- **WHEN** all photos of an import have arrived at home
- **THEN** the import says so

### Requirement: The agent does not trust the server
The agent SHALL carry out only a fixed set of orders, and only within its folder. It SHALL NOT overwrite or delete an original by order, run a program, or follow the server to another address. Its limits SHALL be changed at home only.

#### Scenario: Server taken over
- **WHEN** the server asks to put aside the whole library
- **THEN** the agent does so up to its limit, stops until somebody at home agrees, and every file is still there for 30 days

#### Scenario: Path outside the folder
- **WHEN** an order names a path with `..`, an absolute path or a link that leads elsewhere
- **THEN** the agent refuses it and writes it to its log

#### Scenario: Existing name
- **WHEN** an order would store or move a photo to a name that exists with other content
- **THEN** nothing is changed, and the server is told

#### Scenario: The server is older than the folder
- **WHEN** an order would move or put aside a file whose size or SHA-256 differs from what the server says
- **THEN** the file is not touched, and the server notes the difference

#### Scenario: Many versions of an `.xmp` file
- **WHEN** a server that somebody has taken over replaces the `.xmp` file of a photo again and again
- **THEN** each earlier version is still there for 30 days, and always the last ten

#### Scenario: Reading everything
- **WHEN** more originals are asked for than the limit of the day allows
- **THEN** the agent pauses reading, and says so at home

### Requirement: Connecting the storage
The agent SHALL be connected with a code that is valid once and for ten minutes. It SHALL create its own key, whose private part never leaves it. Agent and server SHALL each prove who they are. An order or a request SHALL NOT be usable a second time, and everything that moves a file at home SHALL be signed by the server.

#### Scenario: Address for the storage
- **WHEN** the owner connects or replaces storage from a phone, browser or desktop application
- **THEN** the displayed and copied command uses the chosen server address, or the address offered to other devices when the window uses loopback
- **AND** if there is no such address, the dialog explains where to check access or how to reopen Arciva at its network address, without issuing a code or changing access

#### Scenario: Another server answers
- **WHEN** a server with another identity answers at the known address
- **THEN** the agent sends nothing and carries out nothing

#### Scenario: Recorded request
- **WHEN** somebody sends a recorded request of the agent again
- **THEN** the server refuses it

#### Scenario: Removed
- **WHEN** the owner removes the agent
- **THEN** its key is refused at once, and all files at home stay. Without another storage, the server works as before the first one

#### Scenario: Second account
- **WHEN** a user who is not the owner opens the settings
- **THEN** they can neither connect nor remove the storage, and see no names of files of others

### Requirement: Comparing words
Agent and server SHALL both show the same six words, and nothing SHALL be sent before somebody has confirmed them on both sides. The words SHALL rest on random numbers that the agent fixes before it knows the one of the server. Without confirmed words, the server SHALL work as if there was no storage.

#### Scenario: Somebody in between
- **WHEN** a proxy answers in place of the server while the storage is connected
- **THEN** both sides show different words, and trying out keys before does not help

### Requirement: Copy of the server at home
The agent SHALL fetch a backup of the database, the masks, the lookup tables and the music of films every night, read it again, and decide itself which older ones it keeps. It SHALL fetch the music also if the server keeps its own backups on the same disk, and so without music.

#### Scenario: Server lost
- **WHEN** the machine in the cloud is gone
- **THEN** a new server, in the cloud or at home, starts from the last backup with the folder of the originals

#### Scenario: Server wants to delete backups
- **WHEN** the server that was taken over sends damaged backups or none
- **THEN** the older ones stay, and the agent warns at home

### Requirement: Photos copied to the storage
The agent SHALL import photos and videos that somebody copies into the folder `arciva-incoming`. It SHALL read them at home and send only previews and data. It SHALL decide by itself whether a file may go, and SHALL NOT rest this on what the server says.

#### Scenario: Memory card copied at home
- **WHEN** new photos are in the folder and nobody writes them any more
- **THEN** they appear in the library, their files move to their places at home, and no original goes to the server if originals are kept only at home

#### Scenario: Known already
- **WHEN** the library has the same file at home
- **THEN** the copy is put aside for 30 days, and the photo is there once

#### Scenario: The same picture in another file
- **WHEN** the library has the picture, but the agent does not find this file in its folder
- **THEN** the file goes to `arciva-twice`, where nothing deletes it

#### Scenario: Still being copied
- **WHEN** a file changes or seems to be incomplete
- **THEN** it waits

#### Scenario: Another account
- **WHEN** the photos are in a folder with `@` and the name of the folder of an account
- **THEN** they belong to this account, and an unknown name is refused

### Requirement: Exports to the home
A user SHALL be able to have an export stored in the folder `arciva-exports` at home instead of downloading it. The agent SHALL accept only files that Arciva exports, and SHALL NOT replace one.

#### Scenario: Several photos
- **WHEN** an export of several photos has finished
- **THEN** they are in a folder of their own at home

#### Scenario: Home is off
- **WHEN** the storage is away while an export finishes
- **THEN** it is stored as soon as the storage is back, as long as the server keeps the export
