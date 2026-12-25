## Why

Some people want Arciva to run on a rented computer, for example at [Fly.io](https://fly.io): it is always reachable, also for visitors of a gallery, and nothing at home has to be open to the internet. Their photos should still stay at home, on a NAS. Terabytes in the cloud are expensive, and the originals are the one thing that cannot be made again.

Today this is not possible. The server reads and writes the originals as files in a folder, so the folder has to be where the server is.

## What Changes

The application moves to the cloud, the originals stay at home. A small program at home, the **storage agent**, connects the two:

- The server in the cloud has the database, the previews and new uploads. It is still the only server.
- The agent runs on the NAS or on a computer beside it. It calls the server, never the other way round. **No port at home is opened.**
- New originals go home, are compared there, and only then leave the cloud.
- Browsing, searching, rating and most of editing work without the home. Full size, exports and downloads of originals need it.
- The agent does not trust the server. Even somebody who has taken over the server cannot delete or change originals at home.
- Database, masks, lookup tables and music are copied home every night, where the server cannot delete them.

**Before that: what the internet needs.** Some protections have to be better before Arciva should be reachable by everybody, whatever happens to the rest of this change. They are part 0 of [tasks.md](tasks.md).

## Impact

- New capability: `home-storage`. Changed later, with the parts that are built: `originals-storage`, `photo-import`, `photo-export`, `photo-trash`, `server-reserve`
- New requests below `/v1/storage`, with a login that is a key and not a password
- New mode of the program: `arciva storage`, in the same image and desktop package
- New state of each photo: whether its original is at home already
- Affected code: about 20 places that open an original as a file, listed in [design.md](design.md#what-has-to-change-in-arciva)
- Without an agent, everything stays as it is. The folder of the originals keeps its form, so the way back home stays open

## State

Built, except for what [tasks.md](tasks.md) leaves open. It was tested with automatic tests on one computer. **Nothing was tried with a real NAS, over a slow connection, or with Fly.io.**

## Limits

- **Previews, places, names and faces are in the cloud.** Whoever breaks into the server sees them. Who does not want that should keep the server at home.
- Full size is as fast as the upload of the connection at home.
- Until a new photo has arrived at home, it exists only on one disk in the cloud. The interface says so.
- For own devices only, a server at home with Tailscale stays simpler, cheaper and safer.

| Document | Content |
| --- | --- |
| [design.md](design.md) | Comparison, architecture, protocol, failures, costs |
| [security.md](security.md) | Attackers, what each can reach, measures, updates, emergency plan |
| [research.md](research.md) | How others do it, known attacks, sources, what was not checked |
| [tasks.md](tasks.md) | Order of work |
