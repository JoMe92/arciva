# ADR-0016: The Storage at Home Does Not Trust the Server

**Status:** Accepted

## Context

A server on the internet can be broken into. The originals cannot be made again, and are too large to keep them all at a provider. They should live on a NAS at home, while the server runs somewhere else. A network drive over a VPN would give the server all rights over them: whoever takes over the server could delete them.

## Decision

- A program at home, the storage agent, calls the server. No port is opened at home. The server stays the only one with a database.
- The agent knows eight orders. It checks each one, never overwrites or deletes an original by order, and never leaves its folder. Deleted photos are put aside for 30 days, which only the agent ends.
- How much the server may read and put aside on a day is decided at home, and can only be changed there.
- Agent and server have keys of their own. Requests are signed as in RFC 9421, orders with the identity of the server. The owner compares six words on both sides once. Six words are only 48 bits, so somebody in between could try out keys until they fit. Therefore both sides add a random number, and the agent fixes its own with a checksum before it sees the one of the server.
- Orders are not noted in the database. They follow from the photos and from what is known about the files at home, so a lost order is made again. Doing one twice changes nothing.
- On the server, an original keeps its key. If only home has the file, a small file beside its place says so (`.<name>.at-home`), and `home_files.bring` fetches it. So code that knows no database can ask as well.
- The agent accepts servers that are a little older or newer, unlike a [helper](ADR-0013-one-server-with-helpers.md).

## Alternatives

- **Network drive over a VPN:** see above. Programs also hang when the connection does.
- **Object storage:** the provider has the originals, and a stolen key can delete them.
- **A synchronisation program such as Syncthing:** it follows deletions, and does not say when a photo has arrived.
- **A password or token for the agent:** a proxy of the provider sees it, and could use it.

## Consequences

- Whoever takes over the server still sees previews and accounts, and can read originals up to the limit.
- Code that opens an original has to use `home_files.bring`. `path_from_key` raises `OriginalAtHome` for a file that is not here.
- Full size, exports and downloads need the connection at home.
- A new kind of order needs a check of its own in `backend/storage_agent/`, and tests with a server that behaves badly.
- The agent compares size and SHA-256 before it moves a file or puts it aside. A server that was restored from a backup can mean another photo than the one that has the name now.
- The server deletes its own file only after the agent has read the one at home again within a day. This costs one more look at each photo there.
- A backup has the whole database, so whoever gets the storage gets the accounts, places and faces as well. Passwords are only there as slow hashes, and second factors encrypted.
- Decisions of the agent must not rest on what the server says. For example, a photo from `arciva-incoming` is only put aside after the agent has found the same file in the library itself.
