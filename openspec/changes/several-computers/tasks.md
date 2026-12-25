Each part can be released on its own.

## 0. Before the first part
- [x] 0.1 Answer the open decisions in design.md
- [x] 0.2 Backup of database and masks to the storage every night (task 3.1 of `originals-on-network-storage`). Edits are only in the database. In one go for SQLite, `pg_dump` for PostgreSQL, checked before it counts, old ones removed, last good one in the settings Built without `pg_dump`: always as an SQLite file, which every computer can read
- [ ] 0.3 Try the originals on a real NAS, also pulling the cable (task 1.8 there)
- [ ] 0.4 Measure on an idle Raspberry Pi and on the real workstation: developing, recognition, export, and the speed of the network. Correct design.md
- [x] 0.5 Restore such a backup on another computer, also from ARM to x64. The guide is written. A backup of a Raspberry Pi is part of the tests, and CI restores it on x64 with Linux and Windows
- [x] 0.6 Compare drive and database after a restore, and offer unknown originals for import They are imported at once
- [x] 0.7 Decision record for one server with helpers

## 1. A helper for the work after an import
- [x] 1.1 `leases`: hand out one after the other, renew, finish with a token in one transaction, expire, limit for the whole work. For PostgreSQL and SQLite
- [x] 1.2 `develop_forever` and `scan_forever` get their work through leases, still on the server only
- [x] 1.3 `helpers`: connect with a code, login with a token, remove
- [x] 1.4 Requests to claim, fetch the file, send results. Results are checked before they are stored
- [x] 1.5 `arciva helper` with developing and recognition, for Linux and Windows
- [x] 1.6 The server leaves this work to helpers while they finish some, and takes it back
- [x] 1.7 Failures: count for the helper or for the photo, pause that grows, list of failed photos with "Try again"
- [x] 1.8 Settings: helpers with their state, what waits, is in work, done and failed, and the time left
- [x] 1.9 Awake only while working, low priority, start with the computer. Pause is in the window
- [x] 1.15 Windows: notification area, and times at which it helps. Needs a new dependency (`pystray`)
- [x] 1.10 Fetch the next file while calculating
- [x] 1.11 Keep new originals on the SSD until they are developed, if there is room
- [x] 1.12 Tests: helper dies, sleeps, hangs, always fails, late result, a file that crashes it, wrong version, removed helper, second account
- [ ] 1.13 Check the goals in design.md with 2,000 RAW photos on the real computers
- [x] 1.14 User guide

## 2. Exports, films and graphics cards
- [x] 2.1 Separate calculating from storing in `export_jobs.py`, `creation_film.py` and `photo_merges.py`
- [x] 2.2 Exports continue after a restart of the server
- [x] 2.3 One place that chooses the ONNX provider, used by all models, with the processor as the way back
- [ ] 2.4 Try `onnxruntime-ep-webgpu` with all models on the real graphics card: does it run, how fast, how stable
- [ ] 2.5 Compare vectors, boxes and masks of the graphics card with those of the processor Built into the helper, which does it before it uses a card. Not tried on a real one
- [x] 2.6 Put the addition into the desktop package if 2.4 and 2.5 are good. CUDA only if it is worth its size It is in the package before 2.4, but off at first

## 3. Several helpers
- [x] 3.1 Choose the kinds of work for each helper
- [x] 3.2 Work that somebody waits for goes first Exports have places of their own on a helper
- [x] 3.3 Wake a sleeping helper
- [ ] 3.4 Measure whether zooming and profile previews are faster on a helper, and only then move them

## 4. A second server in reserve
- [x] 4.1 Send the backup of part 0 to the reserve every 15 minutes, with new previews and masks Instead: `BACKUP_INTERVAL_HOURS=1`, and any computer that reaches the drive is the reserve. Previews are made again
- [x] 4.2 `arciva take-over`: restore and check, then a new identity on the drive, then compare the drive
- [x] 4.3 A server that finds a foreign identity says so and accepts no edits. Correct `--adopt` and the guide for moving
- [x] 4.4 Exercise it, and write down how long it takes. With 30,000 invented photos on a Raspberry Pi 5, all on its SSD: 7.5 seconds for the backup, 8.5 for `restore` with the comparison of the drive. A real NAS will be slower, see 0.3
- [x] 4.5 Decide whether the API should run several times. Decided: no, see design.md
