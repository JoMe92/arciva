# ADR-0010 — Originals in Readable Folders

**Status**: Accepted.

**Context**: People keep their archive on a NAS for decades. Named after checksums, the files are of no use without the database of Arciva.

**Decision**: Store originals as `originals/{account}/{year}/{month}/{file name}`. The checksum stays in the database to find duplicates. A name is reserved on the drive and noted in the database before the file arrives. A later move is noted in `moving/` first, so that it can be finished after a crash.

**Alternatives**: Checksums as names, with links for people: network drives often have no links. Folders for projects: a photo can be in several projects.

**Consequences**: The path of a file can change, so only `assets.storage_uri` says where it is. Names can collide and get a number. Photos of earlier versions keep their name until a command renames them.
