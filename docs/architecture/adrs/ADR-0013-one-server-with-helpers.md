# ADR-0013: One Server, and Other Computers That Help

**Status:** Accepted

## Context

Arciva often runs on a small computer that is always on. A faster one stands beside it and is on for some hours a day. More computers can follow. The slow work, such as developing RAW photos, should go to whichever is free, and nothing may be lost when one disappears.

Starting a second worker on the other computer would need access to the database, to Redis and to the media folder from there. It would open all photos and logins to it, SQLite could not be used, and a job of ARQ that was interrupted by a power cut is only repeated after its time limit. Several servers with one shared database need software for clusters, and at least three computers to decide who is right.

## Decision

- There is one server. It alone writes to the database and to the storage.
- Helpers ask the server for work over HTTP, get the file, and send back the result. All connections start at the helper.
- What has to be done follows from the photos in the database. A **lease** keeps others away from a photo for 60 seconds, and is extended while somebody works on it, for at most 10 minutes. The result is stored in the transaction that ends the lease, so it is stored once or not at all.
- The server uses leases for its own work as well. It leaves work to helpers only while they finish some.
- A failure of a helper counts against the helper. Only a failure on the server marks a photo.
- Helpers need the same version and the same native module as the server, so that it does not matter who developed a photo.
- The helper is a part of the desktop application, and a process of its own there.

## Alternatives

- **A worker with access to database, Redis and folder:** see above.
- **Celery, Temporal, Kubernetes:** a further service to run at home, for a few kinds of work.
- **Several equal servers:** possible later for availability, see `openspec/changes/several-computers/design.md`. It does not make developing faster.

## Consequences

- Files travel through the server. With a slow network this takes longer than the work, so a helper fetches one more photo than it can work on.
- If the server is down, helpers wait.
- A helper has to be updated together with the server.
- New slow work has to be split into preparing, calculating and storing, as in `backend/app/services/shared_work.py`.
