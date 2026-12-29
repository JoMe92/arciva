## Why

Consecutive requests for nearby 1:1 regions repeatedly scan the same JPEG rows. Preparing a whole edited photo on the second request also competes with the next region on small computers.

## What Changes

Retain a bounded set of source rows and the position in one eligible JPEG per process. Continue down the file and serve horizontal movement from those rows. Prefer a finished photo when repeated misses justify preparing one. Decline speculation under memory pressure.

## Impact

[Photo derivatives](specs/photo-derivatives/spec.md), the native reader and the server's rendering budget change together. Originals, exports and HTTP responses stay the same.
