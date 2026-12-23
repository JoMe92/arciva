## Why

Measured on the Raspberry Pi 5 with 12 MP photos. The pixel work in Rust is fast, but photos wait for something else:

| Step | Time |
| --- | --- |
| Import: checksum | 4 ms |
| Import: metadata | 4 ms |
| Import: pixels (Rust) | 190–250 ms |
| Import: waiting until the worker looks at the queue | up to 480 ms |
| Export: pixels (Rust) | 150–180 ms |
| Export: starting exiftool | 190 ms per export, on a phone per photo |
| Export: waiting until the browser asks again | up to 225 ms for a short export, up to 1.2 s for a long one |

Seen in the walkthrough of the export (360×640 to 1440×900): the file "M.jpg" comes back as "m.jpg", and "IMG_1234" as "img-1234". It can no longer be matched with its original by name.

The same steps after the change: 10 photos as single images 2.6 s instead of 4.4 s, one photo 0.36 s instead of 0.8 s, 12 imported photos about 3.1 s instead of 3.7 s.

## What Changes

- The worker looks for new photos every 0.1 s instead of every 0.5 s. That takes less than 1 % of one core.
- exiftool stays open for writing metadata, as it already does for reading.
- The server answers a question about an export as soon as there is something new, instead of being asked again and again.
- Exported files keep the names of their originals.

Not changed: more photos at once in the worker. Three or four instead of two gained little and need 80 to 130 MB more memory. `WORKER_CONCURRENCY` still allows it.

## Impact

- Affected specs: photo-export, photo-import
- Affected code: `exiftool.py`, `export_metadata.py`, `routers/export_jobs.py`, `worker.py`, `exports.ts`
- API: `GET /v1/export-jobs/{id}` gets the optional parameter `known_files`; without it, nothing changes
