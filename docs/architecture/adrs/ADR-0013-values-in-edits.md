# ADR-0013 — Edits Contain the Values of Own Color Profiles

**Status**: Accepted (2026-12-25).

**Context**: Users make calibrations of cameras, profiles of films and lookup tables from photos of a color chart. Edits that only refer to them by an ID would change finished photos when a profile is changed, and lose their colors when it is deleted. RAW files are developed in a process that cannot reach the database ([ADR-0011](ADR-0011-isolated-decoding.md)), previews are shared between accounts that have the same file, and backups have to work on another server.

**Decision**: The edits of a photo contain the numbers themselves: the profile of a film (about 1 KB) and the matrix of a calibration for each light. The ID and the name are only there to be shown. Lookup tables are too large for this (about 400 KB), so edits contain the SHA-256 of their content, and the file is stored under it once and never changed. Everything that is calculated is calculated in Rust, in the crate `color-profiles` of Chroma Lab: finding the chart, calibrations, film profiles, tables, and files for other programs.

**Alternatives**: References with versions (needs checks of the account at every preview, and a second copy in backups). OpenCV for finding the chart (90 MB more in the image, and not usable in the browser; it was the measure for the own detector). Python with NumPy for the calculation (slower on a Raspberry Pi, and the same work would be done twice).

**Consequences**: Photos keep their colors whatever happens to a profile, and backups need nothing but the tables. A better version of a calibration has to be applied again by the user, which is intended. Previews of a calibration carry its values in their address. A weekly job deletes tables that nobody lists and no edits use.
