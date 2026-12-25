# Importing photos

## From your device

1. Open **Import** in a project, or in the library.
2. Choose **From this device**, or on a computer **A whole folder**. You can also drop photos, videos and folders onto the window.
3. Check the photos and take out those you do not want.
4. Start the import.

![The import window with the choice between device and library](images/import.webp "Choose files, drop them, or take photos from the library.")

The import continues in the background while you look at other pages, and photos appear as soon as they are ready. **Keep the browser tab open** until all photos are uploaded. After that, the server finishes the work alone. The header of every page shows how much is left. Press it for more, for example how long it will take. A message says when all photos are ready.

If you import in one window and open Arciva in another, or on another device, it tells you there that photos are still on their way.

If a photo fails, the others continue. Arciva names the photo and the reason, and offers **Try again**.

A file can also arrive but be damaged, for example because of a faulty memory card. Arciva then says **1 photo damaged** and names it, until you close the message. Wait for the end of the import before you erase the card. If the [originals are at home](devices.md#originals-at-home), wait until Arciva says that all photos are there.

### Many photos at once

You can start to look and rate while hundreds of photos are still on their way:

- **Nothing is sent twice.** After a break, **Try again** sends only what is missing. If you open Arciva over HTTPS, photos up to 100 MB that are already in your library are recognised without sending them.
- **JPEGs come first.** If your camera saves RAW and JPEG, you see every shot long before all RAW files are uploaded. A rating for the JPEG also counts for its RAW file.
- **RAW photos** first show the picture of the camera. Arciva [develops them](raw.md#what-arciva-does-by-itself) afterwards.
- **Photos without a picture yet** are at the end of the project, and move to their place once they are ready.
- **Descriptions and suggestions** of the [AI](suggestions.md) follow in the background.

## A whole folder

Choose only the top folder, for example `2026`. Arciva imports all photos, RAW files and videos in it and in all folders below, however deep they are. Before the import, you see every folder with its content and can leave out folders or single files.

Arciva remembers the folder of each file, for example `2026/05/Shooting/Original`. You find it again:

- in the library under **Folders**, sorted like on your computer
- in the search, for example `shooting original`
- in the **Info** of a photo

If the same file is in several folders, it is stored once and appears in each of them. If you imported photos before Arciva remembered folders, import the folder again: the photos are recognised and get their folders.

### Originals and exports

Files in a folder with finished photos are marked as **Export**, so you never take them for the original. Arciva recognises such a folder by a word in its name or in that of a folder around it: Export, Exports, Exported, Exportiert, Delivery, Deliveries, Delivered, Lieferung, Edited, Retouched or Bearbeitet, also as in `03_Export`. RAW files always count as originals.

- The filter **Origin** of the library shows originals only or exports only. In a project, the filters hide exports.
- An export is never stacked with the RAW file it was made from, and [Similar photos](library.md#similar-photos) leaves exports out.
- RAW and JPEG files are only stacked if they come from the same folder, or from folders next to each other that are called RAW, JPEG or Original.

## From the library

Choose **From the library** to add photos that are already in Arciva. They are not copied.

Choose a source, for example a day under **Dates**, and tap the photos. **Select all** takes all photos that are shown and not in the project yet. On a computer, `Ctrl`+`A` does the same, and a click with `Shift` selects all photos from the last one you clicked. You can go on to another day or project: what you selected stays selected.

With **Keep ratings and edits from other projects**, you continue from the work done there. Without it, the photos start fresh.

![Choosing photos from the library](images/import-library.webp "Photos that the project has already are marked.")

## From another app

Lightroom, Capture One and other apps know more about your photos than the files do. See [Switching from another app](switching.md) to bring ratings, albums and edits along.

A rating, color label or flag that is stored in a photo itself is used in every import into a project, as long as the photo has none there. Keywords in the file are found by the search.

## Supported files

| Type | Formats |
| --- | --- |
| Photos | JPEG, PNG, TIFF, HEIC, HEIF, HIF, AVIF, WebP, GIF, BMP |
| Videos | MP4, MOV, M4V, AVI, MKV, WebM, MTS, M2TS, MPG, MPEG, WMV, 3GP |
| RAW | 3FR, ARW, CR2, CR3, CRW, DCR, DNG, ERF, FFF, IIQ, KDC, MEF, MOS, MRW, NEF, NRW, ORF, ORI, PEF, RAF, RAW, RW2, RWL, SR2, SRF, SRW, X3F |

[RAW photos](raw.md) explains how RAW files are developed and which cameras have limits. Other files in a folder are left out. The server sets the largest file size, usually 1000 MB.

**Videos** are stored unchanged. You can watch, rate and export them, but not edit or turn them. Your browser has to know the format: MP4 with H.264 works everywhere, and Arciva offers other videos as a download if the browser cannot play them. Some phones note the time of a video in UTC, so it can differ by some hours. You can [correct it](library.md#correct-the-capture-date).

## Is there enough space?

**Settings → Storage** shows how much of the disk is used and free, also while an import is running. Below it is about how many more photos fit. This is an estimate from your latest photos and their previews: if you change from JPEG to RAW, fewer will fit.

You can also ask the [assistant](suggestions.md), for example "How many photos can I still import?".

To make space, [delete photos in the trash for good](library.md#trash). Removing them from a project frees nothing.

## Duplicates

Arciva compares the content, not the name. A photo that you import twice is stored once. Photos that merely look alike are kept, see [Similar photos](library.md#similar-photos).

## Dates

Arciva uses the time at which the camera took the photo. If the file does not contain it, the day of the import counts. You can [correct the date](library.md#correct-the-capture-date).
