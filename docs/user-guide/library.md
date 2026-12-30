# Library, similar photos and trash

The library shows all photos of your account, whether or not they are in a project.

![The library with all photos](images/library.webp "The newest photos come first.")

In the grid, a star with a number at the bottom left of a photo shows your rating.

Open a photo and use the arrows beside the photo count to see the previous or next one. On a computer the arrows are below the photo. On a phone they are at the top, and you can also swipe.

## Find photos

Press `/` to go to the search. Open **Filters** to narrow the results. The button with the number of matches returns to the photos. `Esc` also closes the filters and keeps your choices.

- **Source:** all photos, the photos of a project, a date, or the [folders](importing.md#a-whole-folder) they were imported from.
- **Search:** name, folder, camera, date, or what was [found in the photo](suggestions.md#people-and-things), also combined, for example `fujifilm may 2024`. Months also work in German, and accents do not matter: `umlaut` finds `Ümläut`. Every word must fit, but words like `a`, `on` or `auf` do not count, and `women` also finds `woman`.
- **Filters:** file type, originals or [exports](importing.md#originals-and-exports), with, without or only [photos of your phone](#photos-of-your-phone), stars, colour label, camera, lens, a period of time, and [who or what is in the photo](suggestions.md#people-and-things).
- **Order:** newest or oldest first, last added first, or by file name. The photos of a project begin with those added last, until you choose another order. On a phone, the order is a button with two arrows. Photos that are only on your phone appear among the others while the newest are first. A search by meaning always has the best results first.
- **View:** grid or list, on a phone in the **Filters**. On a wide screen, **Size** beside **Grid** changes the thumbnail size. On a phone, pinch the grid or choose **Settings → Thumbnails**. Drag the handle at the edge of a long list to jump to a date, while the photos are sorted by date. It names what the photos of the list do not share: month and year, only the month within one year, weekday and day within one month, and the time within one day.

In a large library in the browser you can jump straight to older photos while the newest come first, with no filters and RAW and JPEG shown separately. When you select a range or **Select all**, Arciva first checks the complete list. If the order has changed in the meantime, select the photos again.

When your browser asks to save data, Arciva can use a smaller picture for a cropped tile on a high-density screen. You still see the full detail when you zoom in.

The bar above the photos shows your search, active filters and the number of matches. Swipe sideways to see more filters. Choose a filter to remove it. Focus moves to the next filter so you can keep going with the keyboard. **Clear all** at the end of the bar returns focus to **Filters**. In tight spaces, look for **All ×** at the end of the bar or, in landscape, **×** beside **Filters**.

### Photos of your phone

Photos that the [backup of the app](phone.md#back-up-the-photos-of-the-phone) sent have a small phone on their picture, and **From: Phone** in their details. The filter **Phone photos** shows all photos, those **Without phone photos**, or **Only phone photos**. It also works on the map and for similar photos. The device remembers your choice, and the bar above the photos names it. You can also search for "phone".

In the app for Android, a photo with **On phone** is not on the server yet. You can already rate and edit it in a project, see [Photos that only the phone has](phone.md#photos-that-only-the-phone-has). A search or a filter that only the server can answer leaves these photos out, and a line above the photos says so.

If a photo is marked wrongly, or not marked at all, select it and choose **From the phone** or **Not from the phone** under **More**. **Undo** takes it back.

Sometimes Arciva cannot tell whether photos come from a phone: if the app before version 0.53 sent them, if another app shared them with Arciva, if you picked them by hand in the app or chose a folder of the phone, or if they are newer than a backup of the server that was restored. Their details then say **It is not known whether this is from your phone**, and the AI does not look at them, unless you have allowed all photos of the phone. Find them under **Sort out phone photos**, **Unknown origin**, select them, and choose **From the phone** or **Not from the phone** under **More**.

Arciva also sorts these photos into five kinds: photos, screenshots, documents, notes such as a price tag or a parking sign, and pictures you have received. The filter **Phone photos** can show only one of them, for example **Only screenshots**. **Without screenshots and documents** hides both, and keeps all other photos, also those of your camera. The device remembers this choice. The search knows the words as well.

- **Screenshots and received pictures** are recognised by their album, their name and their size.
- **Documents and notes** are recognised by what they look like. For that, turn on **Find animals and things** in the settings under **AI**. Your server does it itself, and sends the photos nowhere.
- If Arciva was wrong, select the photos and choose **Kind of photo** under **More**. Arciva does not change it again, unless you choose **Let Arciva find it out again**.
- Photos from before this version are sorted once you choose **Sort them** at the same place in the settings.

### Sort out the photos of your phone

**Filters → Sort out phone photos** shows what of your phone is in Arciva, in groups with their number and size. **This phone** in the app leads there as well.

- **Suggested to delete:** what the AI thinks you will hardly miss. It needs [your permission](suggestions.md#photos-of-your-phone) first.
- **Screenshots**, **Documents**, **Notes** and **Received pictures**. **Older than a year** shows only old screenshots.
- **Several shots of a scene** leads to the [similar photos](#similar-photos).

**Show all** opens a group in the library. Select what can go, and choose **Move to trash**. For suggested photos you can also choose **Keep**.

**One by one** shows each photo large. On a phone, swipe **up to keep** it and **down to move it to the trash**. The buttons below and the arrow keys do the same. To the left and right are the other photos, and **Undo** takes back one decision after the other. **Keep** also means that the AI does not suggest to delete the photo any more.

If the list changed while you were sorting, check **Library** and **Trash**. For a change within one project, check that project and the library. When only some files changed, Arciva leaves out **Undo** for that group to protect the other files. This can happen when another device moved a photo first.

Photos that only the phone has are left out until the server has them. What you move to the trash stays on the phone, and is not sent again.

### Smart albums

A search with filters that you need again can be kept: search or set the **Filters**, choose **Save as album…** beside them and enter a name. On a phone, the button is in the open **Filters**. Your albums are on all devices of your account, in a row above the photos. On a phone, open the **Filters** to see them; the row stays while something is searched or filtered. A tap opens one, a second tap shows all photos again.

An album is not a copy. It always shows the photos that match now, so new ones appear by themselves, for example all RAW photos of one camera with four stars and up. To change it, open it, change the filters, choose **Save as album…** again, enter the same name and choose **Replace**. **Delete album** removes only the album, never photos.

Without a connection, you can still choose an album that has already loaded. If the list is missing, it loads automatically when you are back online. If loading fails, **Try again** reloads just the albums.

A search by [meaning](suggestions.md) cannot be saved, only a search for words.

If you come back within a few minutes, the library is as you left it.

## See the edits of a project

Open a photo in the library to see the original without project edits. This also applies when you have chosen a project as the source. If you imported an export, the changes already in that file stay visible.

Each project can have its own edits. Choose its name below the photo, or on a phone choose **More** and then the project. **Edited** marks projects with saved edits. The same photo opens in the project you choose.

## Work with several photos

Click the circle at the top right of a photo, which appears below the mouse, and then more photos. Or choose **Select** first, on a phone as well, and then tap the photos or **Select all**. `Ctrl` with a click also selects, and `Shift` with a click selects all photos on the way from the last one. The most common actions are above the photos, on a phone at the bottom, and all others under **More**. You can then:

- **Add to project**, an existing or a new one. **Undo** in the message takes them out again
- **Export**, or **Share gallery** to [show them to others](exporting.md#share-a-gallery)
- On a phone, tap **Turn**. On a computer, open **More**. Choose **Turn left**, **Turn right** or **Turn upright**, which finds the right direction itself
- **Use AI ratings**, if the [AI functions](suggestions.md#descriptions-and-suggested-ratings) are on
- **New collage, book or film…**, see [Collages, books and films](exporting.md#collages-books-and-films)
- **Change capture date…** and **Change place…**
- **Title and keywords…**
- **Move to trash**

**With the keyboard:** press `Tab` until a photo has a frame, and move with the arrow keys. `Enter` opens the photo, `Space` selects it, and `Shift` with an arrow key selects all on the way. `Ctrl`+`A` selects all photos, and `Esc` ends the selection. [Keyboard shortcuts](shortcuts.md#library) has the keys for the actions.

One action can change up to 20,000 photos. For more, select them in parts, for example by year.

![Three selected photos and the actions above them](images/library-select.webp "The actions appear when you select photos.")

Turning a photo or changing its date or texts applies everywhere: in the library, in all projects and in exports.

## Correct the capture date

Select photos and choose **Change capture date…** (under **More**, in a project under **Actions**).

| Choice | Use it for |
| --- | --- |
| **Set** | One date for all selected photos, for example scans. |
| **Move** | A camera whose clock was wrong. All photos move by the same time and keep their distances. |
| **From file** | Going back to the date in the file. |

![The window Capture date](images/dates.webp "Move corrects a wrong camera clock.")

The date in the original file stays as it is. Exports carry the new date.

## Choose the place

Many cameras do not save where a photo was taken. Select photos and choose **Change place…** (in the library under **More**), or click the place in the **Info** of a photo.

| Choice | Use it for |
| --- | --- |
| **Map** | One place for all selected photos. Type a town or coordinates, or tap the map. |
| **Track** | A GPX file from a watch, a phone or a GPS device that you carried with you. Each photo gets the place where you were when you took it. |
| **From file** | Going back to the place in the file. |
| **None** | Photos that should not be on the map. |

For **Track**, choose the time zone that the clock of the camera had. If the clock was wrong, [correct the capture date](#correct-the-capture-date) first. A photo without a track point within 15 minutes stays as it is, and so do photos that have a place, unless you tick **Also photos that have a place already**.

The original file stays as it is, and one undo takes the change back for all photos.

## Title, caption, keywords and copyright

Open or select photos and choose **Title and keywords…**. In the library, **Info** of an open photo has it as well.

- **One photo:** the fields show what the photo has, from its file or from you. Change what you like, or empty a field to remove the text.
- **Several photos:** what you fill in is set for all of them. Empty fields stay as they are. Keywords can be added to those the photos have, or removed.

Separate keywords with commas. The search finds titles, captions and keywords, and one undo takes the change back for all photos. The original file stays as it is, exports carry the new texts. The caption is one paragraph, line breaks become spaces.

## Map

**Map** in the library shows where your photos were taken, if the phone or the camera saved it, or if you [chose the place](#choose-the-place). The numbers say how many photos are at a place. Click or tap one to go closer. Beside the map, or below it on a phone, are the photos of the visible part. A tap opens a photo.

![A map with the numbers of photos at each place, and the photos beside it](images/map.webp "The numbers show how many photos are at a place.")

**Show in library** opens the library with only these photos, for example to add them to a project or to export them. The filter **Area on the map** can be combined with the other filters and saved as a [smart album](#smart-albums).

The map with coasts, borders and towns is part of Arciva: nobody else learns where you took your photos. The names of towns are in the language of Arciva. It shows regions, not streets. Whoever runs the server can choose [another map](../configuration.md#map) with more detail.

Exported photos contain the place only [if you want it](exporting.md).

## Similar photos

![Three groups of similar photos](images/similar.webp "Each group has a suggestion.")

**Similar photos** groups shots that look alike, such as a burst. Arciva compares your photos in the background, also while the page is closed, and each photo only once. Until it has finished, the page says how far it is, for example "1,200 of 4,000 photos compared", and already shows the groups found so far. New photos are compared after their import.

Arciva marks one photo in each group as **Suggested**. Click a photo to see it large. In the strip below, a star without a number marks the suggestion. A tick marks a photo you selected for the trash. If you zoom in, the next photo shows the same place.

Select what can go, or press **Mark the others** to select all but the suggested one. **Move to trash** at the top, on a phone at the bottom, then moves all selected photos, and **Undo** brings them back. Check the suggestion first, you know best which one matters.

If all photos of a group should stay, press **Keep all**. The group is done and only comes back when another similar photo joins it. **Show more groups** at the end loads the next ones.

## Trash

If loading more photos fails, the ones already on screen stay selected. **Try again** loads the missing part. When a different device has already restored some files, check the library and trash. Arciva only offers to undo a complete restore.

Photos in the trash do not appear in projects, in the library or in exports.

![The trash with two photos](images/trash.webp "Select photos to restore them.")

Click a photo to see it large before you decide. You can restore it or delete it for good right there. Select several the same way as in the library, also with the keyboard.

- **Restore** puts them back, also into their projects and with their edits.
- **Delete for good** and **Empty trash** cannot be undone. You can cancel until you confirm. After that, the dialog stays open until Arciva finishes or reports a problem.
- Photos are deleted automatically after 30 days, unless your server uses another time.
- Arciva keeps a checksum of each deleted file to recognise it later. The checksum says nothing about the picture, and you can still import the photo again.

**Remove from project** is different: the photo leaves this project only and stays in the library.
