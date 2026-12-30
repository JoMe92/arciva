# ADR-0023 Gallery feedback and photo versions

**Status** Proposed

## Context

A photographer can replace a shared copy between a visitor opening it and sending a comment. A second visitor can rate the same photo while the photographer reads an earlier response. The [gallery host](ADR-0019-gallery-host.md) and Arciva can both be offline.

## Decision

Keep three values with different lifetimes.

- The version of a numbered photo identifies the shared copy. The visitor page sends it with a single-photo mark or comment. A changed star value records this version. Choosing the photo keeps the version of an existing rating. A missing historical version stays unknown.
- The host counts changes to each gallery. Arciva checks this counter before replacing the locally held feedback. A manual check waits for a complete validated answer. The time of a successful check advances even when there are no changes.
- Arciva maintains its own revision per gallery. Local changes and accepted host changes advance it in the same transaction. An acknowledgement includes the revision shown to the photographer, so it cannot hide later arrivals. Earlier visits survive a change of host in the local visitor tables.

Group feedback by owner, gallery, numbered copy and visitor before applying client conditions. Only after matching do we reduce the results to file IDs. Compare the photographer’s stored rating using the chosen project’s link to the same file. Leave the existing photo list independent of feedback.

## Alternatives

A timestamp would depend on agreement between clocks and could miss changes in the same second. A single rating per photo would lose the link between a rating and the visitor who marked a place. A second searchable copy of all feedback would require a rebuild and recovery path on both databases.

## Consequences

The application can read the last received state while the host is unreachable. The counters support synchronization and acknowledgement. They do not reconstruct withdrawn comments or every earlier star value. A host replacement changes the visitor identifiers of retired visits. The new host receives a fresh range of positive identifiers. A filter naming a retired visitor requires a new choice, even if the new host reuses that number. Library searches read relevant gallery data before paging. Measure the cost on large accounts before introducing a persistent index.
