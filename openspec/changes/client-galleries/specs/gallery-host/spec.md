## ADDED Requirements

### Requirement: Published galleries on a separate host
The owner of a server SHALL be able to connect a gallery host, a separate program with a public address. Published galleries SHALL be served by it without any request to the server. The server SHALL open all connections. The gallery host SHALL receive nothing but published galleries.

#### Scenario: Server is off
- **WHEN** a gallery is published and the server at home is turned off
- **THEN** visitors can open it, and their feedback arrives when the server is on again

#### Scenario: Only what was shared
- **WHEN** a project has 100 photos and a gallery with 30 of them is published
- **THEN** the gallery host has files and data of these 30 only, without places, file names and library IDs

#### Scenario: No gallery host
- **WHEN** no gallery host is connected
- **THEN** galleries work at the address of the server as before

### Requirement: Connection to the gallery host
The connection SHALL be made with a code for one use and a comparison of words, and every request SHALL be signed. The gallery host SHALL store no secret that gives access to the server. A server SHALL reach only its own galleries on a shared host.

#### Scenario: Repeated request
- **WHEN** somebody records a signed request and sends it again
- **THEN** the gallery host refuses it

#### Scenario: Two servers
- **WHEN** a second server asks for a gallery of the first one
- **THEN** the gallery is not found

### Requirement: Publishing in one step
Visitors SHALL see either the earlier or the new state of a gallery, never a mixture. An interrupted upload SHALL continue, and files that are already there SHALL NOT be sent again.

#### Scenario: Interrupted
- **WHEN** the connection breaks after 12 of 30 photos
- **THEN** the earlier state stays visible, and the upload continues with the 13th photo

### Requirement: Closing without the server
The gallery host SHALL close a gallery at its end by itself and SHALL delete its files. It SHALL take galleries offline when their server had no contact for a set time, 90 days unless changed.

#### Scenario: End while the server is off
- **WHEN** a gallery ends while the server is off
- **THEN** its link and its photos do not work any more, and its files are deleted

#### Scenario: Host cannot be reached
- **WHEN** the owner deletes a gallery and the gallery host does not answer
- **THEN** Arciva says that the gallery is still public, and repeats the order until it is confirmed

### Requirement: Feedback is not trusted
The server SHALL check everything from the gallery host like input of a stranger. Feedback SHALL NOT change ratings, picks, edits, files or anything else outside of the gallery.

#### Scenario: False feedback
- **WHEN** the gallery host sends feedback for a photo that is not in the gallery, or a text beyond the limit
- **THEN** it is left out, and the rest is stored
