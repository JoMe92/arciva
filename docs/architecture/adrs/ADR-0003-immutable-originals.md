# ADR-0003 — Immutable Originals; Derivatives are Versioned

**Status**: Accepted, with an exception. The image data is never changed. Stars, labels and picks are written as XMP into the stored file (RAW: into an `.xmp` file next to it), see `backend/app/services/annotations.py`. After that, the file no longer matches the checksum of the import. Its name does not contain the checksum any more, see [ADR-0010](ADR-0010-readable-originals.md).

**Context**: Trust and reproducibility for users; CDN/cache friendliness.

**Decision**: Originals are never modified after ingest. All edits produce new derivative objects under `derivatives/{sha256}/...`.

**Alternatives**: In-place edits (risk of data loss).

**Consequences**: More storage for derivatives; straightforward auditing and re-rendering.
