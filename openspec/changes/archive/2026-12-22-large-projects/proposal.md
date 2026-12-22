## Why

All measurements so far used a project with 23 photos. A walkthrough with 5,000 photos on the Raspberry Pi showed:

- A project shows only its newest 1,000 photos. The others are missing without any notice, although the total says 5,000.
- The library answers after 5 s, because the database has no index from photos to their projects.
- The list of 1,000 photos takes 1.4 s. For each photo, the server reads the complete metadata and checks four files.
- The grid and the filmstrip create elements for every photo: 38,000 on the desktop with 1,000 photos. Opening a photo took 26 s in the test, scrolling stuttered.
- While one photo is being processed, or if one has failed, the complete list is requested every 4 s.

## What Changes

- A project shows all of its photos.
- The database gets the missing index, also in existing installations.
- The list of a project reads only what it shows and is written as JSON by compiled code instead of Python.
- Grid and filmstrip create only the photos on the screen and shortly before and after it.
- The list is requested repeatedly only while photos are being processed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-library`: projects of any size.
- `mobile-photo-workflow`: grid and filmstrip with many photos.

## Impact

`GET /v1/projects/{id}/assets` has no default limit any more and leaves out empty fields. One new index, created at the first start.
