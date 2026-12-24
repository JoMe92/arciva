# Exporting

An export creates new files with your edits. It works in a project and in the library.

1. Select photos. On a phone, all shown photos are exported if you select none.
2. Choose **Export**.
3. Choose a purpose and start.

![The export window with three purposes](images/export.webp "Most exports need only a purpose.")

| Purpose | Result |
| --- | --- |
| **To share** | JPEG, longest side 2048 pixels. Small files for messages and the web. |
| **Full size** | JPEG in full resolution, for prints and albums. |
| **To edit further** | TIFF in full resolution, for other programs. |

One photo is delivered as an image file, several as a ZIP archive. On phones, up to ten photos are delivered as image files that you can pass on with **Share**. Finished exports can be downloaded for 24 hours, unless your server uses another time.

If the file of a photo is damaged or missing, it is left out, and Arciva names it at the end. All other photos are exported.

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
- **Include where they were taken:** the location is left out unless you choose this. Consider this before you publish photos taken at home.

**Videos** are copied as they are, whatever the format and size, and without a watermark. Without **Include where they were taken**, the place noted in the file is removed. A track that action cameras record during the video stays in it.

Save a combination you often use as a preset. Presets are stored in this browser only.

Unless you choose other names, exported files keep their name. They also keep date, camera data, copyright, title, caption and keywords, with your [changes](library.md#title-caption-keywords-and-copyright).

**From the library:** a photo gets the edits of the project it was added to last. You can also export it without edits.

![The export window with open settings](images/export-settings.webp "All settings")

## Print

In a project, choose **Print** from the menu. Arciva arranges the selected photos on pages and makes a PDF of them, which you open and print on any device.

- **Paper:** A3, A4, A5, US Letter, 10 × 15 cm or 13 × 18 cm, portrait or landscape.
- **Photos per page:** 1 to 20, with the margin and the space between them that you choose. Many printers cannot print closer to the edge than 3 to 5 mm.
- **Below each photo:** nothing, its file name or its title.
- **Turn photos to use the paper better:** an upright photo on wide paper is turned, and the other way round.
- **Fill the space:** no white around the photos, but their edges are cut off.

In the print window of your device, choose **Actual size** or 100 %. The PDF has 300 dpi, contains your edits, and is sharpened for paper. The small preview shows the photos without edits.

## Share a gallery

Show photos to others by passing on a link. They need no account and no app, only a browser.

1. Select photos in a project, or in the library. In a project, all shown photos are shared unless you select several.
2. Choose **Share gallery** from the menu. On a phone in the library, it is under **More**.
3. Give the gallery a title. Choose how long the link works, whether it needs a password, and whether visitors get a download button.
4. Choose **Create link**, and send it. You need not wait until all photos are ready.

**Everybody with the link can see the photos,** also people it was passed on to. They see nothing else:

- Visitors get copies with your edits, at most 2048 pixels wide or high. The copies contain no place, no camera data and no file names. Later edits do not change them.
- Without the download button, visitors can still save what their browser shows, as on every website.
- Photos that you move to the trash disappear from the gallery too.
- With a password, visitors see nothing before they enter it. Send it in another way than the link, for example by phone.

**Library → Shared galleries** lists all your galleries. There you copy a link again, change the title, the end or the password, or delete a gallery. You also see how often each was opened and when last. A deleted link stops working at once.

A link only opens where Arciva can be reached. If your server is only in your home network, visitors must be in it too. To share with others, Arciva needs an address on the internet, see [HTTPS](../configuration.md#https). In the desktop application, only the devices that you [let in](../desktop.md#phone-and-other-devices) can open it, so export the photos and send them instead.

If you run a reverse proxy, its log contains the full links. Arciva leaves the secret part out of its own log.

## Social media image

In a project, choose **Social media image** from the menu. It places the photo on a background without cutting it off. Choose 4:5, 1:1, 1.91:1 or 9:16, and white, black, charcoal, sand or your own colour. **Border** leaves more space around the photo. Videos cannot be used.

If several photos are selected, choose between:

- **An image for each photo**, all in the same format, for example for a post with several pages. The files are numbered in the order of the photos.
- **One collage** of up to 9 photos. Arciva arranges them in rows so that they are as large as possible. **Fill the space, and cut the edges off** makes them all fill their places.

![The window Social media image](images/social.webp "The photo stays complete.")

## Download all originals

**Settings → Download all originals** gives you one ZIP file with all originals of your library, sorted into a folder for each day. Edits and photos in the trash are not included. If the download is interrupted, your browser can continue it.
