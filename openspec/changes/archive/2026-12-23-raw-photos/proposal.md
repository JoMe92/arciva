## Why

RAW photos were shown as the picture the camera stores in them, but exported from the sensor data. Measured with files of 35 cameras:

- An export was about half as bright as the photo on the screen, with or without edits.
- Ten cameras, among them Sony, Panasonic, DJI and Google, store only a picture of 480 to 1920 pixels. Their photos were blurred on the screen and could not be magnified.
- Exporting one photo of a Fujifilm X-T4 took 41 seconds on a busy Raspberry Pi 5.
- Photos of the Nikon Z 8 could not be exported at all.
- PEF, SRW, RWL, NRW, X3F and other files were not offered for import, were not told apart from JPEG files, or did not form pairs.

## What Changes

- RAW photos are developed during import, in Rust on all processor cores. Screen, zoom and export show the same photo, as bright as the camera made it.
- Bent lines and dark corners of the lens are corrected as much as the camera did it. This is measured by comparing the sensor data with the picture of the camera, so it works for every maker.
- The developed photo is kept as a JPEG in full size, so opening, magnifying and editing is as fast as with a JPEG photo.
- Unchanged RAW photos are exported as PNG and TIFF with 16 bits per color.
- If the compression of a file is unknown, the picture of the camera is used, as long as it has all pixels.
- Import, pairs and filters know the RAW files of all common cameras.
- A script downloads free sample files of 35 cameras for tests.

## Impact

- New capability: photo-raw
- RAW photos imported before keep the picture of the camera on the screen until they are processed again. Their exports change.
- Affected code: native module, RAW adapter, worker, export, list of file types
