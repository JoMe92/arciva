# Importing photos

## From your device

Where you start decides where the photos go.

- **In a project**, choose **Import** in the header above the photos. The window shows the project name. You can also add photos [from the library](#from-the-library).
- **In the library**, choose **Import** in the header. The photos go into the library without a project, even when you are looking at one project's photos. On a touch screen, choosing files starts the import right away. When importing a [memory card](phone.md#import-a-memory-card), you can also name a new project.
- **On the Projects page**, open **Import** beside **New project**, or **+** on a phone. Choose **Import photos into the library**. As soon as you choose the files, the import starts and the library opens.

When the import window opens, choose **From this device**. With a mouse you can also choose **A whole folder** or drop photos, videos and folders onto the window. Check the photos, take out any you want to leave out and start the import.

If Arciva cannot read a file or folder, **Show more names** reveals any paths that did not fit in the warning. Check whether you can open them on your device and choose them again. You can import the other photos meanwhile.

![The import window with the choice between device and library](images/import.webp "Choose files, drop them, or take photos from the library.")

The import continues in the background while you look at other pages, and photos appear as soon as they are ready. **Keep Arciva open** until all photos are uploaded. If you close it earlier, the browser or the [desktop application](../desktop.md) asks first, even if the import is paused. In the desktop application, choose **Cancel** on Windows or **Keep working** on Linux, or press **Escape**. The import continues or stays paused as before.

If you close Arciva anyway, photos that have not arrived are left out. Import the folder again to add them. Arciva skips the photos it already has. Only the app for Android can [send photos while it is closed](phone.md#get-photos-from-the-phone-into-arciva).

Once all photos are uploaded, nothing is lost any more. The server prepares them alone, also when the browser is closed. In the desktop application, the server ends with the window, and prepares the rest at the next start.

The ring in the header of every page shows how many photos are left. Press it for more, for example how long it will take, and for the [queue](#the-import-queue). Press beside it to close it: the import goes on. A check mark in the ring says when all photos are ready. If photos could not be imported, or the import waits for you, a message above the page says so. You can close it, the ring still shows it.

If you import in one window and open Arciva in another, or on another device, it tells you there that photos are still on their way.

If a photo fails, the others continue. Arciva names the photo and the reason, and offers **Try again**.

A file can also arrive but be damaged, for example because of a faulty memory card. Arciva then says **1 photo damaged** and names it, until you close the message. **What is wrong?** tells the reason for each one: the file is empty or not complete, it is no photo at all, macOS made it to keep notes about another file, or the picture has more pixels than the server allows. **Try all again** there, or **Try again** in the details of a photo, reads the file once more, for example after an update of Arciva. Wait for the end of the import before you erase the card. If the [originals are at home](devices.md#originals-at-home), wait until Arciva says that all photos are there.

### The import queue

Press the ring in the header, then **Show queue**. You see:

- how many photos are uploaded, and how many the server still prepares
- which photos are being sent now, and what comes next
- the progress of each folder
- photos that failed, with the reason and **Try again**

Use **Show more failed uploads** or **Show more folders** to see the rest of a long list. **Try again** retries every failed upload, including those further down the list. The result stays visible while you read it.

**Hide queue** closes the details. A running import continues and a paused one stays paused.

**Pause** holds the import until you press **Go on**, for example while you need the connection for something else. **Stop import** leaves out the photos that still wait. What arrived stays, and if you import the folder again later, nothing is stored twice.

If you close Arciva during an import, a few photos that did not arrive keep an empty place that says **Not uploaded**. Import the same files or the whole folder again: they fill their places. You can also move such a place to the trash.

If the server does not answer for a while, the import waits and goes on by itself. If its disk or your account is full, the import first sends what still fits. Then it pauses and says so. Make space and press **Go on**.

If your login ends during an import, log in again and press **Go on**. If somebody else logs in instead, the photos that wait are left out.

### Many photos at once

You can start to look and rate while hundreds of photos are still on their way:

- **Nothing is sent twice.** After a break, **Try again** sends only what is missing. If you open Arciva over HTTPS, photos up to 100 MB that are already in your library are recognised without sending them. Arciva then says how many **were already here**.
- **JPEGs come first.** If your camera saves RAW and JPEG, you see every shot long before all RAW files are uploaded. A rating for the JPEG also counts for its RAW file.
- **RAW photos** first show the picture of the camera. Arciva [develops them](raw.md#what-arciva-does-by-itself) afterwards.
- **Photos without a picture yet** are at the end of the project, and move to their place once they are ready.
- **Descriptions and suggestions** of the [AI](suggestions.md) follow in the background.

## A whole folder

Choose only the top folder, for example `2026`. Arciva imports all photos, RAW files and videos in it and in all folders below, however deep they are. Before the import, you see every folder with its content and can leave out folders or single files.

Reading a folder with many thousands of photos takes a moment. Arciva counts the files it has found meanwhile, and you can cancel.

Some browsers do not let Arciva read a folder, for example Firefox and Safari, and all browsers if the address begins with `http://` and is not `localhost`. The browser then reads the folder itself, shows nothing for a while, and asks whether you want to **upload** all files. Agree to it: you still choose afterwards what to import. To avoid the wait and the question, drop the folder onto the window instead, or [open Arciva over HTTPS](../installation.md#use-it-from-a-phone-or-another-computer) with Chrome or Edge.

Chrome and Edge ask whether the page with the address of Arciva may view the files of the folder. Agree to it: Arciva looks for photos in this folder only, and nothing is imported before you say so. Arciva cannot take this question away in a browser. The [desktop application](../desktop.md#import-a-folder) does not ask: it opens the dialog of your system and reads the folder you choose there.

Arciva remembers the folder of each file, for example `2026/05/Shooting/Original`. You find it again:

- in the library under **Folders**, sorted like on your computer
- in the search, for example `shooting original`
- in the **Info** of a photo

If the same file is in several folders, it is stored once and appears in each of them. If you imported photos before Arciva remembered folders, import the folder again: the photos are recognised and get their folders.

### Originals and exports

Files in a folder with finished photos are marked as **Export**, so you never take them for the original. Arciva recognises such a folder by a word in its name or in that of a folder around it: Export, Exports, Exported, Exportiert, Delivery, Deliveries, Delivered, Lieferung, Edited, Retouched or Bearbeitet, also as in `03_Export`. RAW files always count as originals.

- The filter **Origin** of the library shows originals only or exports only. In a project, **Exports** in the filters shows or hides them.
- An export is never stacked with the RAW file it was made from, and [Similar photos](library.md#similar-photos) leaves exports out.
- RAW and JPEG files are only stacked if they come from the same folder, or from folders next to each other that are called RAW, JPEG or Original.

## From the library

Choose **From the library** to add photos that are already in Arciva. They are not copied.

Choose a source, for example a day under **Dates**, or search and filter as in the [library](library.md#find-photos), and tap the photos. **Select all** takes all photos that are shown and not in the project yet. On a computer, `Ctrl`+`A` does the same, and a click with `Shift` selects all photos from the last one you clicked. You can go on to another day or project: what you selected stays selected.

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

**Settings → Photos → Storage** shows how much of the disk is used and free, also while an import is running. Below it is about how many more photos fit. This is an estimate from your latest photos and their previews: if you change from JPEG to RAW, fewer will fit.

You can also ask the [assistant](suggestions.md), for example "How many photos can I still import?".

To make space, [delete photos in the trash for good](library.md#trash). Removing them from a project frees nothing.

## Duplicates

Arciva compares the content, not the name. A photo that you import twice is stored once. Photos that merely look alike are kept, see [Similar photos](library.md#similar-photos).

## Dates

Arciva uses the time at which the camera took the photo. If the file does not contain it, the day of the import counts. You can [correct the date](library.md#correct-the-capture-date).
