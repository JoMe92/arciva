## Why

Android already keeps a library in SQLite and ships the editor. A phone should be able to
finish a photo without a connection, including on a device with little memory. Two caches
of decoded pictures and multiple copies of a large image during export compete for memory.

## What changes

Keep the common interface and its edit format. Use the existing library for the start
without a server described in phone-photos. Bound the work of the grid, adapt the preview
while dragging and give Android a native build of the same Chroma Lab renderer for export.
Keep a working local path on other devices and for edits that need other inputs.

## Impact

Android, the shared editor and the Android build. No change to the server API, accounts,
original files or backup rules. Compare the output, memory and elapsed time with generated
photos before extending acceleration to other tools.

## Scope of local processing

The standard APK can connect later. Arciva Local is a separate installation with
no internet permission. Neither needs an account to edit a photo. Both use the
same edits and renderer. No network request is needed to choose the processor.

Use WebGL 2 for channel tables only after a check against the WebAssembly renderer.
Keep manual selections and repairs as strokes. The existing RAW contract uses the
embedded picture. Full development would need a supported decoder and camera
profiles, and matching results when a user connects later. An object selection
also needs the model and a durable image for the mask. The current local library
cannot back up such an image. Keep these functions outside the offline tool set
until those inputs and their storage can be provided locally.
