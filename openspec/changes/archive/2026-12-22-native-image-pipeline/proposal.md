## Why

A measured walkthrough (phone 390×844 @3x, desktop 1440×900, Raspberry Pi 5) shows three gaps that keep Arciva from being fast and complete:

- An opened JPEG is shown from its 256 px thumbnail, stretched to 1170 device pixels on a phone. Every photo looks blurred, and edits are previewed on that thumbnail.
- Exports ignore all edits. A RAW export writes the RAW bytes into a file named `.jpg`.
- Importing a 24 MP JPEG takes about 1.9 s of CPU time because the same file is decoded five times in Python.

## What Changes

- Add a Rust module that decodes a photo once and produces its size, pixel fingerprint and all derivatives. The worker uses it for every import.
- Create a 2048 px preview for every photo and show it in the detail view. Existing photos get theirs in the background.
- Render exports with the saved edits in Rust, using the same Chroma Lab core as the live preview.
- Treat photos as duplicates only when their pixels are identical. Until now two similar shots of a burst could share a fingerprint and the second one was dropped.
- Save flips and free crop rectangles; the API discarded them.
- Let browsers cache photo files, compress text responses, and split the frontend by page.
- Stop writing to the database on every request and run SQLite in WAL mode. Parallel thumbnail requests failed with "database is locked".
- Serve the app for direct links and reloads even without an installed service worker.

## Capabilities

### New Capabilities
- `photo-derivatives`: which image sizes exist and how they are served.
- `photo-export`: what an exported file contains.
- `photo-import`: how imports are processed and duplicates are detected.
- `app-delivery`: loading behaviour of the app itself.

### Modified Capabilities

None.

## Impact

- New `native/` crate, installed as the Python package `arciva-imaging`. **Building the backend from source now needs a Rust toolchain.** Docker images include the built module.
- Backend: worker, export jobs, asset routes, session handling, database setup.
- Frontend: detail view, route loading, renderer package update.
- Existing media stays valid. New preview files add roughly 0.3–0.8 MB per photo.
