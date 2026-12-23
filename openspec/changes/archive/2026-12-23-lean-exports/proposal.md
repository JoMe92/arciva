# Lean exports

## Why

The walkthrough of the two remaining exports showed:

- "Download all images" first writes an archive with every original to the disk of the server and compresses JPEG files again, which costs time and saves nothing. The browser then loads the whole archive into its memory before it saves it. With a large library this fills the SD card of a Raspberry Pi and crashes the browser of a phone. Photos that are in no project are missing.
- "Cancel export" only stops the display. The server keeps on rendering.
- Exports render one photo at a time, although much of the work uses one processor core.
- The social media image has its download button below the fold on phones and out of view in landscape. It cannot be shared.
- The settings contain a language that has no effect.

## What Changes

- All originals are downloaded as one archive that is written while it is sent. Nothing is stored on the server, and the browser saves it straight to the disk and shows its own progress.
- Archives of exported photos are also saved without a copy in memory.
- A cancelled export stops on the server.
- Two photos are rendered at the same time.
- The social media image fits on phones without scrolling and can be shared.
- The setting without effect is gone, and with it the "Save" button of the settings.

## Impact

- Specs: `photo-export`
- Code: `image-hub` routes, `export_jobs`, `originals_archive` (new), `GeneralSettingsDialog`, `SocialMediaExportModal`, `shared/api/exports`
- Removed: `/v1/bulk-image-exports` with its jobs and the export indicator. The table stays, unused.
