# Color charts and lookup tables

Three tools for photographers who want exact colours, or the colours of a film they use:

| You want | You need | You get |
| --- | --- | --- |
| [True colours from your camera](#calibrate-a-camera) | One RAW photo of a ColorChecker Classic | A **calibration** for the RAW photos of this camera |
| [The colours of a film](#make-the-profile-of-a-film) | The same chart, photographed with your camera and on film | A **film profile** for RAW photos of all cameras |
| [A finished style](#lookup-tables) | A `.cube` file, or a photo you have edited | A **lookup table** (LUT) for all photos |

Arciva knows the ColorChecker Classic with 24 patches, also the one in the ColorChecker Passport. Everything you make is on the page **Color profiles**, which you reach from everywhere in the navigation. It lists your calibrations by camera, your film profiles and your lookup tables. There you make new ones, and rename, download and delete them.

**Nothing changes by itself.** A calibration, profile or table only counts for the photos to which you apply it. It is an edit like all others: you can undo it, copy it to other photos and export it. If you change or delete a profile later, your photos stay as they are.

## Calibrate a camera

Two copies of a camera do not see exactly the same colours, and lamps change them further. The chart shows how far off yours are.

1. **Photograph the chart** as a RAW photo in the light of your series. It should lie evenly in the light, without reflections, and be at least a tenth of the picture wide. Nothing on it may be too bright.
2. Import the photo. On the page **Color profiles**, choose **Calibrate a camera…** and then the photo. This saves the calibration without changing a photo. Or open the photo in a project, and choose **Edit → Develop → Calibration**, then **Use a color chart…**, to apply the calibration at once.
3. Arciva looks for the chart and marks its patches. Check that each mark lies on a patch. If not, choose **Correct the chart** and drag the round corners. If the chart was not found, you can look for a small one, or mark it yourself.
4. Look at the result. Each patch is shown as it should be (top) and with the calibration (bottom). A sentence says how good it is. If something is wrong with the photo, for example a reflection, it is named together with what helps.
5. In a project, choose what to take from the chart:
   - **True colors of the camera** suits all RAW photos of this camera in similar light.
   - **White balance** suits only photos in exactly the same light.
6. In a project, choose where to apply it: this photo, the selected ones, or all RAW photos of this camera in the project. Then choose **Save and apply**. On the page **Color profiles**, choose **Save**: the calibration then waits under **Edit → Develop → Calibration** for the photos of this camera.

**How many lights?** One photo in daylight is enough for sun, clouds and shade. Take a second one in lamp light and add it to the same calibration. Arciva then mixes both to suit the light of each photo. LED and fluorescent lamps are better with a calibration of their own.

**Choose a look as well.** The calibration comes before the camera profile, so you can still use Classic Chrome or another one. "Arciva Standard" is meant to please and is a little more colourful than the original. The difference that the tool shows is that of the calibration alone.

**Old charts.** The colours of the chart changed in November 2014. If yours is older, choose **Older** under **Correct the chart**. The date is on its back.

## Make the profile of a film

If calculation fails, retry with the same two chart photos. Wait for the result to be saved before making a lookup table. Removing an exposure asks for confirmation. The photos stay in your library.

This is for people who like to experiment. You photograph the same chart in the same light with your digital camera and on film. Arciva calculates what the film does to the colours.

1. On the page **Color profiles**, choose **New film profile**. It is there if [Analog photography](film.md#show-the-tools-for-film) is switched on. Enter a name, the film and the light.
2. **Take the photos.** Put both cameras in the same place. Take one RAW photo of the chart, and five pictures on film: −3, −1.5, 0, +1 and +2 stops. The light must not change in between.
3. **Scan the film** with the same settings for all pictures and without automatic corrections. Import the scans and the RAW photo. [Develop](film.md) a scan of a negative first, with the same development for all.
4. Choose the RAW photo and the scan for each exposure. The same RAW photo can be used for all of them. Check in each photo that the chart was found.
5. Arciva calculates the profile as soon as one exposure has both photos, and again with each further one. The result shows the colours of the film above those of the profile.

If a chart photo is temporarily unavailable, its measured colours stay in the profile. Choose **Try again** beside the affected photo to reload its name and preview.

Everything is saved at once, so you can go on another day when the film is developed.

- **For RAW photos,** the profile appears under **Edit → Develop** in **Your films**.
- **For all other photos,** choose **Make a lookup table**.

One exposure is enough to try it out, but then brightness and contrast are a guess. With five, Arciva also finds out how exact the shutter of the old camera is. A film looks different in each light, so make one profile for each.

**Without RAW photos,** choose **Two finished pictures** in step 1. You then need a picture of the chart as it is, and one as it should become. This profile only becomes a lookup table.

## Lookup tables

A lookup table says for each colour which other one it becomes. Many styles and film looks are offered as such files.

- **Use one:** open a photo, choose **Edit → Looks → Lookup Table**. It is applied after your other colours. **Strength** makes it weaker.
- **Import files:** in the same tool, or on the page **Color profiles**. Arciva reads `.cube` and `.3dl` files, and HaldCLUT pictures as PNG or TIFF.
- **Make one of your edits:** edit a photo, open **Lookup Table**, enter a name and choose **Save**. The table contains exposure, colours, levels, curves, HSL, point colours, black and white, colour grading and split toning. It cannot contain what differs from place to place: crop, layers, sharpness, noise reduction, dehaze, grain and vignette.

Arciva expects tables for finished pictures (sRGB). A table made for log footage of a video camera gives wrong colours on photos.

## Use them in other programs

The menu **⋮** beside each entry on the page **Color profiles** offers downloads:

| File | For |
| --- | --- |
| `.dcp` of a calibration | RAW programs such as Lightroom, Camera Raw and RawTherapee |
| `.cube` of a film profile for photos | Programs that edit finished pictures |
| `.cube` of a film profile for ACEScct video | Colour grading of videos |
| `.cube` of a lookup table | All programs that read lookup tables |

On finished pictures, a film profile is an approximation: the camera has already changed their colours. It is most exact on RAW photos in Arciva.
