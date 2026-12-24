# Importing photos

## From your device

1. Open **Import** in a project, or in the library.
2. Choose **From this device**. On a computer, you can also drop photos or whole folders onto the window.
3. Check the photos and take out those you do not want.
4. Start the import.

![The import window with the choice between device and library](images/import.webp "Choose files, drop them, or take photos from the library.")

The import continues in the background while you look at other pages, and photos appear as soon as they are ready. **Keep the browser tab open** until all photos are uploaded. After that, the server finishes the work alone.

If a photo fails, the others continue. Arciva names the photo and the reason, and offers **Try again**.

### Many photos at once

You can start to look and rate while hundreds of photos are still on their way:

- **JPEGs come first.** If your camera saves RAW and JPEG, you see every shot long before all RAW files are uploaded. A rating for the JPEG also counts for its RAW file.
- **RAW photos** first show the picture of the camera. Arciva [develops them](raw.md#what-arciva-does-by-itself) afterwards.
- **Photos without a picture yet** are at the end of the project, and move to their place once they are ready.
- **Descriptions and suggestions** of the [AI](suggestions.md) follow in the background.

## From the library

Choose **From the library** to add photos that are already in Arciva. They are not copied. With **Keep ratings and edits from other projects**, you continue from the work done there. Without it, the photos start fresh.

![Choosing photos from the library](images/import-library.webp "Photos that the project has already are marked.")

## From another app

Lightroom, Capture One and other apps know more about your photos than the files do. See [Switching from another app](switching.md) to bring ratings, albums and edits along.

A rating, color label or flag that is stored in a photo itself is used in every import into a project, as long as the photo has none there. Keywords in the file are found by the search.

## Supported files

| Type | Formats |
| --- | --- |
| Photos | JPEG, PNG, TIFF, HEIC, HEIF, HIF, AVIF, WebP, GIF, BMP |
| RAW | 3FR, ARW, CR2, CR3, CRW, DCR, DNG, ERF, FFF, IIQ, KDC, MEF, MOS, MRW, NEF, NRW, ORF, ORI, PEF, RAF, RAW, RW2, RWL, SR2, SRF, SRW, X3F |

[RAW photos](raw.md) explains how RAW files are developed and which cameras have limits. Other files in a folder, such as videos, are left out. The server sets the largest file size.

## Duplicates

Arciva compares the content, not the name. A photo that you import twice is stored once. Photos that merely look alike are kept, see [Similar photos](library.md#similar-photos).

## Dates

Arciva uses the time at which the camera took the photo. If the file does not contain it, the day of the import counts. You can [correct the date](library.md#correct-the-capture-date).
