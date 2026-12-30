# Architecture Decision Records

ADRs capture the key technical decisions that shape the system. Each record contains status, context, decision, alternatives and consequences. The text of a decision stays as it was made; the status says what applies today. For a new decision, copy an existing record and take the next number.

| ID | Title | Today |
| --- | --- | --- |
| [ADR-0001](ADR-0001-metadata-storage.md) | Metadata in PostgreSQL, Binaries in Object Storage | Changed: files in a folder, no object storage |
| [ADR-0002](ADR-0002-content-addressing.md) | Content-Addressed Global Asset Store | Changed: deleting through the trash, other file names |
| [ADR-0003](ADR-0003-immutable-originals.md) | Immutable Originals; Versioned Derivatives | Accepted, except for ratings |
| [ADR-0004](ADR-0004-async-post-upload.md) | Asynchronous Post-Upload Processing | Accepted |
| [ADR-0005](ADR-0005-mono-repo.md) | Mono-Repo Structure | Accepted |
| [ADR-0006](ADR-0006-queue-library.md) | Queue Library: ARQ (Async) or RQ (Simple) | Accepted: ARQ |
| [ADR-0007](ADR-0007-storage-adapter.md) | Pluggable Storage Adapter | Partly: only the file system |
| [ADR-0008](ADR-0008-stable-identifiers.md) | Stable Identifiers (UUIDv4) | Accepted |
| [ADR-0009](ADR-0009-recognition.md) | People and Things Are Recognised on the Server | Accepted, except that the assistant may learn names |
| [ADR-0010](ADR-0010-readable-originals.md) | Originals in Readable Folders | Accepted |
| [ADR-0011](ADR-0011-isolated-decoding.md) | Decode Photos in Isolated Processes | Accepted |
| [ADR-0012](ADR-0012-mobile-app.md) | The App for Phones Shows the Web Interface under the Address of the Server | Changed by ADR-0018: also without a server |
| [ADR-0013](ADR-0013-one-server-with-helpers.md) | One Server, and Other Computers That Help | Accepted |
| [ADR-0014](ADR-0014-lean-photo-list.md) | The List of a Project Is Read from Indexes | Accepted |
| [ADR-0015](ADR-0015-values-in-edits.md) | Edits Contain the Values of Own Color Profiles | Accepted |
| [ADR-0016](ADR-0016-small-base-image.md) | The Image Is Built on Wolfi | Accepted |
| [ADR-0017](ADR-0017-storage-at-home.md) | The Storage at Home Does Not Trust the Server | Accepted |
| [ADR-0018](ADR-0018-local-library.md) | The App for Phones Has a Library of Its Own | Accepted, being built |
| [ADR-0019](ADR-0019-gallery-host.md) | Galleries for Clients Are on a Server of Their Own | Accepted |
| [ADR-0020](ADR-0020-application-updates.md) | The desktop window controls installation | Proposed |
| [ADR-0021](ADR-0021-library-windows.md) | Jump to positions in large photo libraries | Proposed |
| [ADR-0022](ADR-0022-photo-regions.md) | Read large photographs by region and share rendering capacity | Proposed |
| [ADR-0023](ADR-0023-gallery-feedback.md) | Gallery feedback and photo versions | Proposed |
