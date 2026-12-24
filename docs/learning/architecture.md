# Architecture concepts

The main patterns in Arciva, and why they were chosen. The [architecture overview](../architecture/arc42.md) has the details.

## One repository, two applications

Backend and frontend are in one repository and are released together as one container image. Still, they only talk over the HTTP API. That keeps the operation simple and the parts separate.

## Slow work happens in the background

Processing a RAW file takes seconds. If the API did this during the request, others would have to wait. So the API only accepts the file and puts a job into a queue in Redis. A second process, the worker, does the work. See [Background jobs](async-workers.md).

Exports are an exception. They run in the API process as background tasks, with the image processing in threads.

## Files and metadata are separate

Photos are files in a folder, and everything about them is in the database. The class `PosixStorage` in `backend/app/storage.py` is the only place that knows the folder structure.

The database has the SHA-256 checksum of each original, which makes duplicates easy to find. The file itself is stored by year and month with the name it had, so that people find their photos without Arciva too. See `backend/app/services/original_places.py`.

## Edits are settings

Edits do not produce a new image. Arciva saves only the settings, for example "exposure +0.5", and applies them when showing or exporting. You can change them at any time without losing quality, and each project can have its own.

## One renderer for browser and server

The edits are written in Rust, in the project `quickfix-renderer`. It is compiled to WebAssembly for the browser, and used by `native/` on the server. The preview and the export match because they run the same code.

## Two databases

SQLAlchemy works with PostgreSQL and with SQLite. SQLite needs no server and suits development. Every query must work on both.
