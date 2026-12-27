# gallery-host Specification

## Purpose
Show galleries to visitors on the internet, while the server at home stays closed.

## Requirements

### Requirement: Published galleries on a separate host
The owner of a server SHALL be able to connect a gallery host, a separate program with a public address. Galleries for it SHALL be served without any request to the server. The server SHALL open all connections. The gallery host SHALL receive nothing but these galleries.

#### Scenario: Server is off
- **WHEN** a gallery is published and the server at home is turned off
- **THEN** visitors can open it, and their feedback arrives when the server is on again

#### Scenario: Only what was shared
- **WHEN** a project has 100 photos and a gallery with 30 of them is published
- **THEN** the gallery host has files and data of these 30 only, without places, file names and library IDs

#### Scenario: No gallery host
- **WHEN** no gallery host is connected
- **THEN** galleries work at the address of the server, and the owner of the server can connect one in the dialog that shares photos

### Requirement: Connection to the gallery host
Only the owner of the server SHALL connect, change or disconnect the gallery host. The connection SHALL be encrypted, and every request SHALL carry a random key. The gallery host SHALL keep only a fingerprint of the key, and no secret that gives access to the server. A server SHALL reach only its own galleries on a shared host.

#### Scenario: Wrong key
- **WHEN** a request has no key or another one
- **THEN** it is refused, and nothing of any gallery is told

#### Scenario: Two servers
- **WHEN** a second server asks for a gallery of the first one
- **THEN** the gallery is not found

#### Scenario: Disconnect
- **WHEN** the owner disconnects the gallery host
- **THEN** all galleries on it go offline and their copies there are deleted, and if it does not answer, the owner reads that they stay public

### Requirement: Setup at Fly.io
Arciva SHALL set up a gallery host in the account of the owner at Fly.io with a token and a name. The token SHALL neither be stored nor logged. Repeating the setup with the same name SHALL keep the galleries.

#### Scenario: First setup
- **WHEN** the owner enters a token and a free name
- **THEN** Arciva creates address, storage and server, and is connected afterwards

#### Scenario: Interrupted
- **WHEN** the setup fails and the owner starts it again
- **THEN** it goes on with what is there, without a second server or storage

#### Scenario: Other application
- **WHEN** the name belongs to an application that is no gallery host
- **THEN** nothing in it is changed

### Requirement: Publishing in one step
Visitors SHALL see either the earlier or the new state of a gallery, never a mixture. An interrupted upload SHALL continue, and files that are already there SHALL NOT be sent again.

#### Scenario: Interrupted
- **WHEN** the connection breaks after 12 of 30 photos
- **THEN** the earlier state stays visible, and the upload continues with the 13th photo

### Requirement: Closing without the server
The gallery host SHALL close a gallery at its end by itself and SHALL delete its files. It SHALL delete all galleries when no server had contact for 90 days.

#### Scenario: End while the server is off
- **WHEN** a gallery ends while the server is off
- **THEN** its link and its photos do not work any more, and its files are deleted

#### Scenario: Host cannot be reached
- **WHEN** the owner deletes a gallery and the gallery host does not answer
- **THEN** Arciva repeats the order until it is confirmed

### Requirement: Feedback is not trusted
The server SHALL check everything from the gallery host like input of a stranger. Feedback SHALL NOT change ratings, picks, edits, files or anything else outside of the gallery.

#### Scenario: False feedback
- **WHEN** the gallery host sends a text beyond the limit or asks for a file that was not offered
- **THEN** it is refused, and nothing is stored or sent
