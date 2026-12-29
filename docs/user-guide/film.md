# Analog photography

Arciva develops scans of film: it finds the picture in the scan, turns a negative into a photo, and stores what a scan cannot know, such as the camera and the film. Everything else, from rating to exporting, works as with digital photos, also in the same project.

![A developed photo with the profiles beside it](images/film-photo.webp "Film development is in the part Develop under Edit")

## Show the tools for film

Open the menu **⋮** in a project and switch on **Analog photography**. You also find it under **Settings → General** as **Show the tools for film**. It counts for all your projects and devices.

![The menu with the switch Analog photography](images/menu.webp "The switch in the menu")

If you only take digital photos, leave it off: then there is nothing about film in your menus. Your developed photos stay as they are when you switch it off, and you can still change their development.

If you developed scans or entered film data with an earlier version, it is already on.

## Develop a photo

[Import](importing.md) the scans into a project. JPEG, TIFF with 8 or 16 bits, and RAW files of a camera all work.

Open a scan and go to **Edit**. **Film development** is in the first part, **Develop**, because all other tools build on it. The key `N` opens it from everywhere in the project. Choose **Develop photo**. Arciva looks at the scan: color negative, black and white negative or positive, the film base, the edges of the picture, brightness and color cast. If it takes the scan for something else, choose the right one under **Kind of film**.

For digital photos, the tool stays one closed line in this part.

## Develop a whole roll

1. Select the scans in the grid, for example with **Select all**.
2. Choose **Auto → Develop film scans** at the top. On a phone, it is in the menu **⋮**.

Or open one of the scans and choose **Develop all … shown** in the tool. Photos that are developed already stay as they are.

![A project with scans of film](images/film-scans.webp "Before: the scans") ![The same project with developed photos](images/film-grid.webp "Afterwards: the photos")

`Ctrl`+`Z` takes it all back in one step. The scans in the original files do not change.

If some scans could not be analysed, choose **Try again** in the message to retry just those scans with the same settings. **Undo** takes back the changes to the other scans.

**Tip:** scan a little more than the picture, so that some of the clear edge of the film is visible. Switch off automatic colors, sharpening and inversion in the scanner software, and use 16 bits if you can: a negative only fills a small part of the range.

## Change the development

| In the tool | What it does |
| --- | --- |
| **Kind of film** | **Color** and **B&W** for negatives, or **Positive** for a slide, or a scan that was inverted already. |
| **Film** | Gives the photo the character of a kind of film, such as **Warm 200**. Each is shown with your photo. |
| **Print style** | Instead of a film, how the photo is printed, for example **Flat** as a start for own edits. |
| **Pick black** | Takes the film base from a place in the photo, best from the clear edge. In a positive, choose a place that should be black. |
| **Pick white** | Takes the brightest place of the scene. Use both if the colors of a scan are far off. |
| **Room in the shadows** and **Room in the highlights** | Brings back tones that became pure black or white. |
| **Develop again** | Finds all values anew. |
| **Back to the scan** | Removes the development. The crop stays. |
| **Use for the whole roll** | Gives the same values to all photos that are shown. With several photos selected, it is called **Use this development for … others** and goes to these. |

These are the black and the white of the film. Exposure, contrast, temperature and saturation are in **Light** and **Color**, as for any other photo.

A photo that got such values in this tool with an earlier version looks as before. If it has contrast or saturation of this kind, **Remove contrast and saturation** takes them away. **Develop again** finds brightness and colors anew.

When a photo is developed, **Auto** beside **Crop & Align** crops it to the picture and straightens it. It also replaces a crop of your own. For film that was scanned from the wrong side, mirror the photo there.

For fine work, continue with the other parts: exposure, curves, layers and so on work on the developed photo. Develop first, then remove dust and objects: a repair keeps the look the photo had at that time.

The compare button and `B` show the scan.

### Keep a roll alike

Arciva finds values for each photo. If photos were taken in the same light and should look the same, develop one of them to your taste, and choose **Use for the whole roll**.

With several photos selected and **Edit all** switched on, a slider of the tool changes only its own value in all of them. Each photo keeps its own film base.

### Films and print styles

| Kind | Films |
| --- | --- |
| Color negative | **Warm 200**, **Lively 400**, **Portrait 400**, **Landscape 100**, **Fresh 200**, **Green 400**, **Tungsten 800** |
| Positive | **Vivid 50**, **Neutral 100**, **Cool 100**, **Classic 64** |
| Black and white | **Classic 400**, **Modern 100**, **Soft 400**, **Classic 125**, **Low light 3200**, **Crisp 100** |

The names say what kind of film it is, and how fast. They name no product, because none was measured. Below the pictures, the tool describes the chosen one.

Print styles for color: **Flat**, **Lab print**, **Portrait**, **Vivid**, **Golden**, **Cool green**, **Cinema** and **Faded print**. For black and white: **Flat**, **Normal paper**, **Hard paper**, **Warm paper**, **Selenium**, **Sepia** and **Cyanotype**. All of them are our own approximations, not measurements, and do not come from the makers of the films.

## Add what the scan does not know

A scanner writes its own name and the day of the scan into the file. Select the photos and choose **Film data…** under **Actions** or with a right-click, or **Change film data…** in the **Info** tab:

- **Film:** film, the ISO you exposed for, format and roll. Arciva suggests common films and what you entered before.
- **Frame:** for one photo its number. For several, **Number the frames, beginning with** counts them in the order they are shown. If the last frame comes first, choose the order **File name** under **Filters** before.
- **Camera:** camera, lens, aperture and exposure time, for example 1/125.
- **Lab and scan:** development, lab and scanner.

![The window with the film data of eight photos](images/film-data.webp "Film data for a whole roll")

With several photos, empty fields stay as they are. The data belongs to the photo in all projects. You find it in the details, the search finds it, and exports contain it: camera, lens and exposure where other programs look for them, the rest in the comment of the file.

The **capture date** and the **place** have their own dialogs: **Change capture date…** and **Change place…** under **Actions**. For many photos, the date can be set for all, or be shifted.

## Good to know

- The library shows scans as they were imported, because edits belong to a project.
- The frame is found if there is a visible edge. Check photos with very dark or very bright sides, and correct them under **Crop**.
- Dust and scratches are not removed automatically. Arciva does not read the infrared channel of a scanner.
