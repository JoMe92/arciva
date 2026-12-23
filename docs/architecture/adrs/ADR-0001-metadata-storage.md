# ADR-0001 — Metadata in PostgreSQL, Binaries in Object Storage

**Status**: Accepted, changed. Binaries are files in a folder; object storage was never built (see [ADR-0007](ADR-0007-storage-adapter.md)). SQLite is supported next to PostgreSQL. Uploads go through the API, not through presigned URLs.

**Context**: Need reliable queries on projects/assets and durable storage for large image files.

**Decision**: Store metadata in PostgreSQL; store image bytes in Object Storage (MinIO/S3). Keep only keys/paths in DB.

**Alternatives**: Filesystem only (simple, limited scalability), DB BLOBs (backup bloat, performance issues).

**Consequences**: Requires storage service and presigned upload flow; clean scalability and backups.
