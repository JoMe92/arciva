Each part can be released on its own.

## 0. Before the first part
- [ ] 0.1 Answer the open decisions in design.md
- [ ] 0.2 Backup of database and masks to the storage every night (task 3.1 of `originals-on-network-storage`). Edits are only in the database.
- [ ] 0.3 Try the originals on a real NAS, also pulling the cable (task 1.8 there)
- [ ] 0.4 Measure on an idle Raspberry Pi and on the real workstation: developing, recognition, export, and the speed of the network. Correct design.md
- [ ] 0.5 Decision record for one server with helpers

## 1. A helper for the work after an import
- [ ] 1.1 `leases`: claim, renew, finish with a token, expire. For PostgreSQL and SQLite
- [ ] 1.2 `develop_forever` and `scan_forever` get their work through leases, still on the server only
- [ ] 1.3 `helpers`: connect with a code, login with a token, remove
- [ ] 1.4 Requests to claim, fetch the file, send results. Results are checked before they are stored
- [ ] 1.5 `arciva helper` with developing and recognition, for Linux and Windows
- [ ] 1.6 The server leaves this work to helpers while one is there, and takes it back
- [ ] 1.7 Settings: helpers, their state, and what they do
- [ ] 1.8 Tests: helper dies, late result, wrong version, removed helper, second account
- [ ] 1.9 Try it with 2,000 RAW photos and switch the workstation off in between
- [ ] 1.10 Keep new originals on the SSD until they are developed, if there is room
- [ ] 1.11 User guide

## 2. Exports, films and graphics cards
- [ ] 2.1 Separate calculating from storing in `export_jobs.py`, `creation_film.py` and `photo_merges.py`
- [ ] 2.2 Exports continue after a restart of the server
- [ ] 2.3 One place that chooses the ONNX provider, used by all models
- [ ] 2.4 Compare vectors, boxes and masks of the graphics card with those of the processor
- [ ] 2.5 Windows package for helpers with a graphics card

## 3. Several helpers
- [ ] 3.1 Choose the kinds of work and the times for each helper
- [ ] 3.2 Work that somebody waits for goes first
- [ ] 3.3 Wake a sleeping helper, and keep it awake while it works
- [ ] 3.4 Measure whether zooming and profile previews are faster on a helper, and only then move them

## 4. A second server in reserve
- [ ] 4.1 Copy of PostgreSQL that is always up to date, and of the previews and masks
- [ ] 4.2 Command to take over, which first makes sure that the old server is off
- [ ] 4.3 Exercise it, and write down how long it takes
- [ ] 4.4 Decide whether the API should run several times. List of what stands against it in design.md
