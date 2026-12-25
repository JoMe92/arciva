## ADDED Requirements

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
The server SHALL delete its copy of an original only after the agent has confirmed name, size and SHA-256 of the file it has read again. The interface SHALL show which photos are not at home yet.

#### Scenario: Interrupted
- **WHEN** the connection or one of the programs ends during a transfer
- **THEN** it continues later, and the photo exists once at home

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

#### Scenario: Reading everything
- **WHEN** more originals are asked for than the limit of the day allows
- **THEN** the agent pauses reading, and says so at home

### Requirement: Connecting the storage
The agent SHALL be connected with a code that is valid once and for ten minutes. It SHALL create its own key, whose private part never leaves it. Agent and server SHALL each prove who they are, and an order or answer SHALL NOT be usable a second time.

#### Scenario: Another server answers
- **WHEN** a server with another identity answers at the known address
- **THEN** the agent sends nothing and carries out nothing

#### Scenario: Recorded request
- **WHEN** somebody sends a recorded request of the agent again
- **THEN** the server refuses it

#### Scenario: Removed
- **WHEN** the owner removes the agent
- **THEN** its key is refused at once, and all files at home stay

#### Scenario: Second account
- **WHEN** a user who is not the owner opens the settings
- **THEN** they can neither connect nor remove the storage, and see no names of files of others

### Requirement: Copy of the server at home
The agent SHALL fetch a backup of the database and the masks every night, read it again, and decide itself which older ones it keeps.

#### Scenario: Server lost
- **WHEN** the machine in the cloud is gone
- **THEN** a new server, in the cloud or at home, starts from the last backup with the folder of the originals

#### Scenario: Server wants to delete backups
- **WHEN** the server that was taken over sends damaged backups or none
- **THEN** the older ones stay, and the agent warns at home
