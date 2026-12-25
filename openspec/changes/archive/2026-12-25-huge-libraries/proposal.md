## Why

Arciva was built and measured with up to 30,000 photos. With 300,000 on a Raspberry Pi 5, the first page of the library took 38 s, a search for a word 104 s, the overview of the projects 24 s, and every start of the server at least 42 s. The page also loaded every detail of every photo, in 60 requests of 5000 photos.

Most of the time was not lost in Python but in SQLite, which chose an index that finds all photos of an account and then read them all. More Rust would not have helped here: queries that read little do.

## What Changes

- Indexes that contain what a list needs, without those that only tempt SQLite to read everything, and statistics that the worker keeps up to date.
- Queries that read only the beginning of a sorted index, or one project at a time.
- A long list arrives in one request with 33 bytes for each photo. Names, pictures and projects follow for the photos on the screen.
- Repairs of data of earlier versions run once instead of at every start.
- An original is written to the disk before it gets its name, so that a power failure cannot leave an empty file.
- A tool that measures the library with any number of photos.

## Impact

- New: `GET /v1/image-hub/assets/compact`, job `refresh_statistics`, `backend/tools/benchmark_library.py`.
- The first start after the update creates the indexes. With 300,000 photos on a Raspberry Pi 5 that takes about two minutes, once.
- Not included: more than about 440,000 photos in the list view, whose height browsers limit, and actions on more than 20,000 photos at once.
