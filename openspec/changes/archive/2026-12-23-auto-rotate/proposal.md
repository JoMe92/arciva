## Why

Photos lose the note about their orientation when a messenger or another program removes the camera data. In a sample of 23 such photos, 8 lay on their side, and each had to be turned by hand.

## What Changes

- The import finds photos that lie on their side from their content and turns them, with a model that runs on the server.
- "Turn upright" does the same for selected photos that are already there. It can be undone.
- The import only turns wide photos without a noted orientation, and never by 180 degrees. The model has to agree with itself when it sees the photo in all four directions.

Measured with a threshold of 0.85: all 8 sideways photos of the sample are found. Of its 15 upright photos, one of the ground, which has no clear top, is turned. Of 60 other upright photos none is turned, and 54 of them are found when they lie on their side.

## Impact

- Affected specs: photo-rotation
- Affected code: worker, library routes, project and library actions
- The Docker image grows by the model (77 MB) and ONNX Runtime (about 60 MB). Checking takes about 1 second per photo on a Raspberry Pi 5, and up to 4 times as long if the photo is not clearly upright.
