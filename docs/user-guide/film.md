# Film studio

Arciva develops scans of film: it finds the picture in the scan, turns a negative into a photo, and stores what a scan cannot know, such as the camera and the film. The film studio is a mode of a project. Everything else, from rating to exporting, works as usual.

![A developed photo with the profiles beside it](images/film-photo.webp "The film studio, with the profiles in the Film tab")

## Open the studio

Open the project with your scans and choose **Film studio** at the top, or press `N`. On a phone, it is in the menu. The project remembers that the studio is open. **Leave film studio** or `N` closes it again. Your developed photos stay as they are.

The bar below shows how many photos are developed. Beside the photo there is a new tab, **Film**. On a phone, it is under **Edit**.

## Develop a whole roll

1. [Import](importing.md) the scans into a project. JPEG, TIFF with 8 or 16 bits, and RAW files of a camera all work.
2. Open the film studio and choose **Develop all**.
3. Arciva looks at each scan: color negative, black and white negative or positive, the film base, the edges of the picture, brightness and color cast.

![A project with scans of film](images/film-scans.webp "Before: the scans") ![The same project with developed photos](images/film-grid.webp "After Develop all")

`Ctrl`+`Z` takes it all back in one step. The scans in the original files do not change.

**Tip:** scan a little more than the picture, so that some of the clear edge of the film is visible. Switch off automatic colors, sharpening and inversion in the scanner software, and use 16 bits if you can: a negative only fills a small part of the range.

## Change the development

| Tool | What it does |
| --- | --- |
| **Film** | What is on the scan: color negative, black and white negative, or positive (a slide, or a scan that was inverted already). **Develop again** finds all values anew. **Back to the scan** removes the development. |
| **Development profile** | How the photo is printed. Each profile is shown with your photo. |
| **Tones** | Brightness, contrast, whites and blacks of the print. |
| **Colors** | Temperature, tint and saturation. Not for black and white film. |
| **Frame** | **Find frame** crops to the picture and straightens it. It also replaces a crop of your own. **Mirror** is for film that was scanned from the wrong side. **Remove dust** opens the repair tool. |
| **Film base** | **Pick black** takes the film base from a place in the photo, best from the clear edge. **Pick white** takes the brightest place of the scene. Use them if the colors of a scan are far off. |

These tools come before all others. For fine work, continue in the **Edit** tab (on a phone **Fine-tune**): exposure, curves, layers and so on work on the developed photo. Develop first, then remove dust and objects: a repair keeps the look the photo had at that time.

While the studio is open, the compare button and `B` show the scan.

### Keep a roll alike

Arciva finds values for each photo. If photos were taken in the same light and should look the same, develop one of them to your taste, and choose **Use this development for … others** under **Film base**. It applies to the selected photos, or to all that are shown.

With several photos selected, a slider changes only its own value in all of them. Each photo keeps its own film base.

### Profiles

For color: **Flat**, **Lab print**, **Portrait**, **Vivid**, **Golden**, **Cool green**, **Cinema** and **Faded print**. For black and white: **Flat**, **Normal paper**, **Hard paper**, **Warm paper**, **Selenium**, **Sepia** and **Cyanotype**. They are our own approximations of well-known looks, not measurements of single films.

## Add what the scan does not know

A scanner writes its own name and the day of the scan into the file. Select the photos and choose **Film data** under **Actions** or with a right-click, or **Change film data** in the **Film** tab:

- **Film:** film, the ISO you exposed for, format and roll. Arciva suggests common films and what you entered before.
- **Frame:** for one photo its number. For several, **Number the frames, beginning with** counts them in the order they are shown. If the last frame comes first, choose the order **File name** under **Filters** before.
- **Camera:** camera, lens, aperture and exposure time, for example 1/125.
- **Lab and scan:** development, lab and scanner.

![The window with the film data of eight photos](images/film-data.webp "Film data for a whole roll")

With several photos, empty fields stay as they are. The data belongs to the photo in all projects. You find it in the details, the search finds it, and exports contain it: camera, lens and exposure where other programs look for them, the rest in the comment of the file.

The **capture date** and the **place** have their own dialogs: choose them in the **Film** tab, or **Change capture date** and **Change place** under **Actions**. For many photos, the date can be set for all, or be shifted.

## Good to know

- The library shows scans as they were imported, because edits belong to a project.
- The frame is found if there is a visible edge. Check photos with very dark or very bright sides, and correct them with **Change crop**.
- Dust and scratches are not removed automatically. Arciva does not read the infrared channel of a scanner.
