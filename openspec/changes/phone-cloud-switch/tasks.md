## Implementation

- [x] Trace cold start, cached login, local gallery access, editing and backup.
- [x] Persist the choice of library independently of the configured server.
- [x] Protect account data from old pages and late replies, and pause cloud work.
- [x] Preserve a gallery reference per library when upgrading SQLite and copying projects.
- [x] Expose the switch during startup, login and navigation, with a way to choose albums.
- [x] Preserve pending edits before switching and allow a retry on failure.
- [x] Add coverage for offline startup, account isolation, permissions, backup, migration and switching back.
- [x] Document the choice, data boundaries and user steps.

## Device verification

On Android with an existing server and backup, disconnect the network, open Phone, allow camera photos, add an album and edit a photo. Restart the app and check that the edit is there. Open Cloud and check that the server, account and original backup rules remain intact. Repeat with the server unavailable before launch, without a cached login, and with partial photo access.
