# Exporting

An export creates new files with your edits. It works in a project and in the library.

1. Select photos. On a phone, all shown photos are exported if you select none.
2. Choose **Export** in the bar or **Export…** in the menu of a photo.
3. Choose a purpose and start.

![The export window with three purposes](images/export.webp "Most exports need only a purpose.")

| Purpose | Result |
| --- | --- |
| **To share** | JPEG, longest side 2048 pixels. Small files for messages and the web. |
| **Full size** | JPEG in full resolution, for prints and albums. |
| **To edit further** | TIFF in full resolution, for other programs. |

One photo is delivered as an image file, several as a ZIP archive. On phones, up to ten photos are delivered as image files that you can pass on with **Share**. Finished exports can be downloaded for 24 hours, unless your server uses another time.

If the [originals are at home](devices.md#originals-at-home), you can also choose **Store on the storage at home**. The files then go to the folder `arciva-exports` there, instead of a download.

If the file of a photo is damaged or missing, it is left out, and Arciva names it at the end. All other photos are exported.

## When the phone exports

In a project, the app offers **Export as JPEG** if there is no connection or if at least one selected photo is [only on the phone](phone.md#photos-that-only-the-phone-has). The phone makes a separate JPEG with your edits for each photo it can read. It leaves out videos and the location.

Choose **To share** or **Largest available size**. The phone can use up to 24 megapixels from originals on the phone or up to 2048 pixels on the longest side from previews. Under **Settings** you can change JPEG quality and the longest side. Only presets that work with these choices appear.

For other formats, watermarks or contact sheets, wait until the server has all the photos and the connection is back. The dialog then shows your server settings again. Arciva remembers your last choices for the phone and the server separately.

## All settings

Open the settings below the purposes to change:

- **Format:** JPEG, PNG, TIFF or AVIF. AVIF files are smaller than JPEG files that look the same, but older programs cannot open them. Unchanged RAW photos in the original size have 16 bits per colour as PNG or TIFF, see [RAW photos](raw.md#export).
- **Quality,** for JPEG and AVIF: higher means larger files.
- **Longest side:** in pixels, or the original size. Photos are not enlarged beyond their content.
- **Largest file:** in KB, for forms and websites with a limit. Arciva lowers the quality of the JPEG only as far as necessary. If the photo still does not fit, the export stops and says so. Then choose a smaller longest side.
- **Sharpen for the output:** makes up for the softness of a smaller size or of paper. Low or standard suits screens, high suits matte paper. It comes on top of the sharpening in your edits.
- **File names:** as the original, or with a number, the date or the project. With **Own pattern**, you combine `{name}`, `{number}`, `{date}`, `{time}`, `{project}` and `{camera}`, for example `{date}_{project}_{number}`.
- **Watermark:** a text such as `© Your name`, in a corner or in the centre, white or black, with the width and opacity you choose.
- **Contact sheet:** an extra overview of all photos as PDF, JPEG or TIFF.
- **Pairs of RAW and JPEG:** develop the RAW file, or use the JPEG of the camera.
- **Include where they were taken** (for one photo **Include where it was taken**): the location is left out unless you choose this. Consider this before you publish photos taken at home.

**Videos** are copied as they are, whatever the format and size, and without a watermark. Without **Include where they were taken**, the place noted in the file is removed. A track that action cameras record during the video stays in it.

Save a combination you often use as a preset. Presets are stored in this browser only, and so are the settings of your last export with the text of the watermark. They stay after you log out, so other accounts in the same browser see them.

Unless you choose other names, exported files keep their name. They also keep date, camera data, copyright, title, caption and keywords, with your [changes](library.md#title-caption-keywords-and-copyright).

**From the library:** a photo gets the edits of the project it was added to last. You can also export it without edits.

![The export window with open settings](images/export-settings.webp "All settings")

## Print

In a project, choose **Share** at the top and then **Print…**. With a photo open on a phone, choose **⋮ → Share → Print…**. In the grid, look under **More** for selected photos or **⋮** for all the photos shown. Arciva arranges the photos on pages and makes a PDF of them, which you open and print on any device.

![The window Print with a preview of the page](images/print.webp "Print")

- **Paper:** A3, A4, A5, US Letter, 10 × 15 cm or 13 × 18 cm, portrait or landscape.
- **Photos per page:** 1 to 20, with the margin and the space between them that you choose. Many printers cannot print closer to the edge than 3 to 5 mm.
- **Below each photo:** nothing, its file name or its title.
- **Photo in its place:** **Whole photo** shows all of it, with white around it. **Fill** leaves no white, but cuts the edges off.
- **Turn photos to use the paper better:** an upright photo on wide paper is turned, and the other way round.

In the print window of your device, choose **Actual size** or 100 %. The PDF has 300 dpi, contains your edits, and is sharpened for paper. The small preview shows the photos without edits.

## Share a gallery

Show photos to others by passing on a link. They need no account and no app, only a browser.

1. Select photos in a project, or in the library. In a project, all shown photos are shared unless you select several. A gallery can have up to 500 photos.
2. In a project, open **Share** and choose **Share gallery…**. The entry says how many photos you will share. In the library, choose **Share gallery** above the photos. On a phone or if space is tight, look under **More** for **Share gallery…**. For an open project photo on a phone, choose **⋮ → Share**.
3. Say what the gallery is for. This turns on what visitors need, and you can still change every option below:

   | Purpose | What is turned on |
   | --- | --- |
   | **A client selects photos** | Selecting photos, and comments |
   | **Deliver finished photos** | Downloads in full size |
   | **Only show photos** | Nothing |

4. Choose who should be able to open it, see [Who can open it](#who-can-open-it).
5. Check the title. You can add your name and a message for visitors. Choose how long the link works (30 days by default) and whether it needs a password.
6. Choose **Create link**. Then **Copy link**, or **Copy message** for a text with the link and its end. The message only says that there is a password: send it separately. On a phone or tablet, **Send to…** passes the link to another app.

If your device cannot send the link, choose **Try again** or **Copy link** and paste it into a message.

You need not wait until all photos are ready. On the internet, the dialog counts the uploaded photos, and the link works after that.

**Everybody with the link can see the photos,** also people it was passed on to. They see nothing else:

- Visitors get copies with your edits, at most 2048 pixels wide or high, unless you offer downloads in full size. The copies contain no place, no camera data and no file names. Later edits do not change them until you choose **Update photos**.
- Without the download button, visitors can still save what their browser shows, as on every website.
- Photos that you move to the trash disappear from the gallery too.
- With a password, visitors see nothing before they enter it. It needs at least 8 characters and must not be easy to guess. Send it in another way than the link, for example by phone.

![The cover and title of a shared gallery](images/gallery.webp "What a visitor sees") ![An open photo with five stars and a comment](images/gallery-photo.webp "Stars and comments of a visitor")

Visitors can open a photo and use the arrows on either side, swipe or press **←** and **→** to move through the photos shown. The name above the photo is the one you entered for visitors, if any. Tap the photo, choose **Only the photo** or press **F** to hide the controls. Tap or click the photo, or press **F** or **Escape**, to bring them back.

### Who can open it

| Choice | Who can open the link |
| --- | --- |
| **Everybody with the link, on the internet** | Everybody with a browser, also while your server is off. Arciva sends copies to a small server on the internet, the [gallery host](../gallery-host.md). |
| **Only on this computer** | Only you, to try it out. You see this if you have opened Arciva at `localhost`, as in the desktop application. |
| **In your own network** | Whoever can reach your Arciva at home or with Tailscale. |
| **At the address of this server** | Whoever can reach this address. |

You see the first choice and one of the others. If other devices reach your Arciva, open it at that address to share in your own network.

For the internet, the owner of the server connects a gallery host once: with **Set up now** in the dialog, which keeps everything you have entered, or under **Settings → Sharing**. With an account at Fly.io, Arciva sets it up itself: the dialog shows each step, and how to connect a gallery host that you have already. [Gallery host](../gallery-host.md) has all steps, and says what must be done before while the images of Arciva are private. Without visitors it costs about 15 cents a month. **Nobody reaches your Arciva from there.**

**If the settings say "The gallery host does not accept the key",** connect it again with **Update or connect again**, a new token and the same name. This is needed after each `fly deploy` by hand, which takes the key away. Until then, visitors still see the galleries, but Arciva cannot publish, change or delete any, and gets no feedback. Galleries and feedback stay.

Visitors see the same page everywhere, and can do the same.

### Put a gallery on the internet later

Choose **Put on the internet…** at a gallery that is only on your computer or in your network. Title, photos, end and options stay.

- **The link changes.** The old one stops working at once, so send the new one.
- **What visitors have said stays with you:** selections, stars, comments and messages. The page of the gallery shows it together with what arrives later, and marks it **with the old link**. You can still close and delete these comments.
- **Visitors do not see it any more.** With the new link, they enter their name again and begin anew. So wait for those who are still choosing, or tell them. A selection from before cannot be opened again.
- A password stays. Only if it was set with an earlier version of Arciva, you have to enter it again.

### Manage your galleries

**Library → Shared galleries** lists all your galleries with their first photos, and says how often each was opened. **Copy link** is beside each, or **Put on the internet…** if only you can open it. The menu has **View as a visitor**, **Manage**, **Copy message** (on a phone **Send to…**), and changes or deletes the gallery. If a gallery has ended, **Change** gives it a new end, and the same link works again. **New feedback** or **New selection** marks what you have not looked at. Tap the title or the photos to see:

- **how far it is**: **Shared**, **Opened**, **Selection received**, **Finished photos delivered**, with the next step. Your own look with **View as a visitor** counts as opened too. A gallery without a selection has only the first two
- **which photos you share**, and which of them visitors have selected, rated or commented. **Filter client feedback** narrows the list by person, rating, selection, comment and marked place
- **Visitors**: who has sent a selection. **Let them change it again** opens it once more
- **About the whole gallery**: comments that belong to no single photo, and a field to write to all visitors
- the link, with the same menu as in the list
- **Change gallery** for the title, the end, the password and what visitors may do
- **Update photos**, which shows the photos with the edits they have now. Link and comments stay
- **Delete gallery**. The link stops working at once, on the internet within a minute if the gallery host can be reached

In **Change gallery**, **Password for visitors** starts on **Keep** if the gallery has a password. Choose **Replace** and enter a new password of at least 8 characters to change it. Visitors will need the new password even if they opened the gallery before. Choose **Remove** and then **Save and remove password** to let anyone who can open the link see the photos without a password.

![The shared photos with numbers of selections, stars and comments, and the visitor beside them](images/gallery-feedback.webp "What visitors have said")

Tap a photo to see it as visitors do, with everything they said. There you can answer, mark a comment as done, choose **Use as cover**, or remove the photo from the gallery. It stays in your library.

On a photo or under **About the whole gallery**, choose **Delete…** beneath a comment or reply. Visitors can choose **Take back…** on their own comments until you mark them as done. Choose **Keep** to leave the message in place. If you confirm, the message and any mark on the photo are gone for good.

To add photos, select them in the project or the library, choose **Share gallery**, select the gallery under **Gallery** and choose **Add to the gallery**. Visitors use the same link. If the list fails to load, choose **Try again**. If the gallery is gone, choose another one. To make a separate link, choose **New gallery** and then **Create link**.

### What visitors can say

Turn on what you want when you share the gallery, or later with **Change gallery** in its menu.

- **Let visitors choose photos:** for example for prints or a photo book. You can enter how many photos you expect. Visitors see the number, but can choose more. When visitors tap **Send selection**, they see who will receive it and what sending means before they confirm. Afterwards they see the date and can change the selection only if you reopen it. Visitors who only wrote comments or gave stars can also send to say they are done.
- **Let visitors give stars:** one to five for each photo.
- **Let visitors write comments and mark places:** on a photo or on the whole gallery. Visitors can mark the place they mean.

Visitors can close a photo or its comments and return to the same unfinished comment and mark. Closing the dialog for sending the selection also keeps the message. These drafts stay private and are lost when the gallery page is reloaded or closed.

Visitors can keep choosing while the gallery saves their selection and stars. **Send selection** becomes available once the changes are saved. If the connection breaks, **Try again** works in the open photo and in the grid.

Before they say anything, visitors enter a name, and **each has a selection of their own**. Galleries on your own server from version 0.54 or earlier had one selection for all, without names. It is still there: whoever enters a name first goes on with it, and notes have become comments.

When something new arrives, a number appears at **Library**, until you have looked at it. Then the page of the gallery leads you on:

1. **Take the selection into the project…** marks the selected photos as picks in the project you shared them from, or collects them in a new project.
2. Edit the photos.
3. **Deliver finished photos…** shares the selected photos as a new gallery with downloads in full size. They have the edits of the project they were added to last. The first gallery then says when you have delivered, and leads to the new one.

If another visitor sends a selection later, the page begins with it again. Stars and comments of visitors never change your own.

### Compare your rating with a visitor’s

1. Under **Change gallery**, allow stars and comments. Visitors can use the link in a browser. Each rating and comment is saved as it is made, even before anyone sends a selection.
2. **Library** counts galleries with new feedback. A new rating, a change to another star value, a comment or a submitted selection can trigger this. Open **Shared galleries** and tap the gallery title. The full overview clears the notice for the version on screen. Opening only the selection or one filtered photo leaves the notice in place.
3. Choose **Show in project** or open the project and choose **Filters → Client feedback**. For example, set **My rating** to **Exactly 5 stars**, **Client rating** to **Exactly 1 star**, **Comments** to **Open requests** and choose **With a marked place**. A pending suggestion counts only after you accept it.
4. Choose a gallery to narrow the results to one person. Even with **All visitors**, the same visitor must have given the star and marked the place. An open text and a completed mark also fail this combination.

In the **Library**, use **Client feedback** in the filters and save the conditions as a smart album if you need them again. To compare your own stars, choose the project where you rated the photo. A visitor’s rating alone also finds photos outside projects.

### Client comments in a project

1. Open a photo and look under **Info** or **Edit**. Tap the number beside the comment to locate the mark. The eye hides it while you edit. Marks follow the crop and turn where possible. If the place is outside the crop or an earlier copy lacks the necessary information, read the comment instead. Marks never appear in an export.
2. Answer in the relevant gallery. Everyone with the current link can read your reply, even when you filtered by person. **Mark as done** removes the last matching request from the open list. The photo stays open. Use **Completed requests** to find it again and **Not done yet** to reopen it.

### Check for the latest feedback

For an internet gallery, **Refresh feedback** asks the gallery host now. It shows when Arciva last checked the gallery. If the host cannot be reached, your last copy stays available. Try again when the connection returns. The server also checks in the background, more often while you are reviewing feedback.

**Feedback version** follows the gallery’s feedback. **Photo version** identifies the copy the visitor saw when rating or commenting, if known. **Update photos** publishes your latest edits and keeps earlier feedback. If a browser still shows an old copy, check the new version and the marked place before sending again.

If the page updates a photo while you are writing, it keeps your text and hides any unsent mark on the old copy. Remove the old mark, check the new photo and mark the place again if needed.

### What the page explains

Visitors can tap a photo to open it. A single photo fills the available space without cropping. For a series, visitors see the first photo or the one you chose with **Use as cover**. The series keeps its original order. Visitors can close and reopen the short instructions.

- **Choosing photos.** Tap the circle on a photo to select it. With several photos, tap **Select** to choose by tapping anywhere on each photo, then **Done** to return to browsing. **Select all** and **Clear selection** apply to the photos shown. If a filter hides everything, the empty result offers a way back to all photos.
- **Downloading.** If the photographer allows downloads, a single photo downloads directly. For several, choose **Download all** or select the ones you want and choose **Download selected**. The page shows the download size when known and explains where to find the ZIP file on a phone. Downloading never sends your selection to the photographer.
- **On a computer.** Shift and a click select a range, Ctrl and a click select one photo, and the space bar selects the open photo.

### Good to know

- Without the internet, visitors must be able to reach your server, see [HTTPS](../configuration.md#https). In the desktop application, only the devices that you [let in](../desktop.md#phone-and-other-devices) can.
- If you run a reverse proxy, its log contains the full links. Arciva leaves the secret part out of its own log.

## Social media image

In a project, choose **Share** at the top and then **Social media image**, or find it in the window **Export**. With a photo open on a phone, choose **⋮ → Share → Social media image**. Choose 4:5, 3:4, 1:1, 1.91:1 or 9:16. **Whole photo** places the photo on a background without cutting it off, in white, black, charcoal, sand or your own colour. **Fill** cuts off what does not fit: drag the photo to choose the section. The size of the image in pixels is shown below it. **Border** leaves more space around the photo. Videos cannot be used.

On a phone, tap a ratio under **Format** to see how the photo fits. Turn the phone sideways to see the preview beside the settings. The chosen format and colour stay the same. With large text, scroll to reach all the settings and the buttons.

If several photos are selected, choose between:

- **One image each**, all in the same format, for example for a post with several pages. The files are numbered in the order of the photos.
- **All in one image**, with up to 9 photos. Arciva arranges them in rows so that they are as large as possible. **Fill** makes them all fill their places, and cuts their edges off. To place them yourself, make a [collage](#collages-books-and-films).

If **Share or save** fails, Arciva keeps the finished images in the window. Choose **Try again** or **Download**. This also works for an exported [draft](#collages-books-and-films). Closing the share sheet downloads nothing.

![The window Social media image](images/social.webp "The photo stays complete.")

## Collages, books and films

A collage, a book or a film is a draft: Arciva keeps it, and you change it later on any device. Use it for pages with white space, exact positions or text, and for posts with several images.

1. Select photos in a project or in the library.
2. Choose **New collage, book or film**: in a project under **Share** at the top or in the menu of a photo, in the library under **More**.
3. Choose the format, and how many photos are on a page. With one photo on each page, you get a post with several images.
4. Arrange the page and choose **Export** in the header. On a phone, choose **⋮ → Export…**. This is the first entry once the draft contains a photo or video. Choose the file format and press **Export**. If the device supports sharing, press **Share or save** when the files are ready.

On a phone, the curved arrows under the preview undo and redo changes. For several pages, use the arrows beside the page number or tap the number to see **All pages**. With large text or a notice above the editor, scroll vertically to reach the settings.

If a photo or text is tiny or covered, choose its name under **Edit on this page**. You can enter the exact size and position. A very small item has a single handle at the bottom right. Choose **Done** to return to the preview and the page settings.

During an [import](importing.md#from-your-device), press the ring in the header to check how many photos are left without leaving the draft.

![A collage of several photos with its settings](images/collage.webp "A collage")

**Where your drafts are.** A draft belongs to the project it was started in. Open the project, and find it on the left under **Collages, books and films**, on a phone under **Project**. **New…** there starts one with the selected photos, or with an empty page. From the draft, the arrow at the top leads back to the project.

**Projects → Collages, books and films** lists the drafts of all projects, and those you started in the library. On a phone with large text, the drafts appear in one column with larger previews. Tap a tile to open the draft or use its **⋮** menu for more actions.

- **Formats:** 4:5, 3:4, 1:1, 1.91:1 and 9:16 for social media, and 10 × 15 cm to A3 for print. **Own size** takes any width and height.
- **White space:** the two sliders set the space around the photos and between them, and put all photos of the page in rows.
- **Place freely:** drag a photo or a text. It snaps to the edges and middles of the page and of the others; hold `Alt` to prevent this. Pull a corner to change the size. For exact positions, enter the numbers in millimetres or pixels. Photos may overlap, and go beyond the page.
- **Part of the photo:** **Fill** cuts the photo to its place. Zoom, and move it left, right, up or down. **Whole photo** shows all of it.
- **Text:** lines break only where you press Enter. There is one font, with Latin, Greek and Cyrillic letters. Emoji are not possible.
- **Show what the apps cover** marks the areas of a 9:16 page where Instagram and TikTok put their own buttons. They are approximate, and change with the apps.

The draft saves itself. The header shows **Not saved** as soon as you make a change and **Saved** when it reaches Arciva. If saving fails when you go back, **Try again** saves the draft before you leave. **Cancel** keeps you in the editor. **Discard changes** leaves without the unsaved changes.

If you changed the draft on two devices at the same time, Arciva tells you and offers to keep yours as a copy.

**Export** makes JPEG or PNG files, or one PDF with all pages. Pages in centimetres have 300 dpi. The files have the current edits of the photos: those of the project the draft was started in, or in the library those of the project a photo was added to last. The small pictures in the list of drafts show the photos without edits. Videos cannot be used.

If a photo of a draft is moved to the trash, its place stays empty until you restore the photo or remove the place.

### Photo books

1. Select photos, and choose **New collage, book or film**, in a project under **Share**.
2. Choose **Photo book** and a format. The title you enter goes on the cover.
3. Arciva puts your photos on the pages in their order, one to four on each. **Photos per page** sets the same number for all.
4. Change what you want: a page works as in a collage. Choose the page number to see **all pages**. There you open a page, or move it.
5. Choose **Export** (on a phone **⋮ → Export…**), then **PDF**.

![The pages of a photo book](images/book.webp "A photo book")

**Extra paper on each side** is for print shops, which cut the pages after printing. Many ask for 3 mm. Photos at the edge of a page go on into it, so that no white line remains. Keep text some millimetres away from the edge.

A book can have 100 pages. Ask your print shop for the exact size of its pages, and whether it wants the cover as a file of its own.

### Films

A film shows your photos and videos one after another, as a video for phones, televisions and social media.

![A film with its settings](images/film.webp "A film of twelve photos")

1. Select photos and videos, and choose **New collage, book or film**, in a project under **Share**.
2. Choose **Film** and a format: 16:9 for televisions and YouTube, 9:16 for stories and reels.
3. Every photo and every video becomes a page. On a page you can add text and more photos, as in a collage.
4. **Play** shows the film in the browser.
5. Choose **Export** (on a phone **⋮ → Export…**), then **Film (MP4)**.

- **Seconds for each page** counts for all pages. **Another time for this page** makes one longer or shorter. A film can have 100 pages and 15 minutes.
- **Transition** lets the pages fade into each other, or changes them at once.
- **Slow movement** makes the pages a little larger or smaller while they are shown.
- **Add photos or videos** makes a new page for each of them.
- **Add music** chooses a song from a file: MP3, M4A, AAC, FLAC, OGG, Opus or WAV, up to 100 MB. You can choose where it begins and how loud it is. It is played again if the film is longer, and gets quieter at the end. Arciva keeps your music for other films. Use only music that you may use, above all if you publish the film.

**Videos:** a page takes as long as its video, up to 60 seconds. Choose the video on the page to set where it **begins** and its **volume**. **Another time for this page** ends it earlier. If the page is longer than the video, its last picture stays. Music gets quieter while a video can be heard. A page can have one video.

The film has Full HD and 30 pictures a second. The server needs some time for it, on a Raspberry Pi several minutes for each minute of film.

## Download all originals

**Settings → Photos → Download originals** gives you one ZIP file with all originals of your library, sorted into a folder for each day. Edits and photos in the trash are not included. If the download is interrupted, your browser can continue it.
