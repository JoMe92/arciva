## Implementation

- [x] Add per-account revisions, SQLite and PostgreSQL triggers and sparse anchors for the newest photos.
- [x] Keep the cursor and the compact list for other clients, filters, grouped pairs and phone libraries.
- [x] Load windows at the grid and viewer, cancel old destinations and recover changed positions by ID.
- [x] Check selections across gaps against a common revision. Cancel superseded selections.
- [x] Exercise account isolation, reordered rows, pair changes and compact project links on both database engines.
- [x] Compare windows to the compact order on a large synthetic catalog and document the measurement command.
- [x] Find an ID within one anchor block, check short ranges in one window and version suggested pick thresholds separately from positions.
