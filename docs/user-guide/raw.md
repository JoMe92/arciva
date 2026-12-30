# RAW photos

A RAW file holds what the sensor saw. Arciva develops it into a picture, and you edit that picture like any other photo. The sensor data in the file never changes. [Ratings](choosing.md#rate-photos) go into an `.xmp` file next to it, or into the details of a DNG file.

- [What Arciva does by itself](#what-arciva-does-by-itself)
- [Choose a camera profile](#choose-a-camera-profile)
- [Which profiles there are](#which-profiles-there-are)
- [Export](#export)
- [Cameras and files](#cameras-and-files)
- [If something looks wrong](#if-something-looks-wrong)

## What Arciva does by itself

You import RAW files like all other photos. During the import, Arciva:

- **develops the sensor data** and makes the photo about as bright as the picture that the camera stored in the file,
- **corrects the lens**, so that bent lines are straight and dark corners bright, as far as the camera did so too,
- **turns the photo upright**, if the camera was held upright.

The screen, the magnified view and the export show the same result.

**You do not wait for this.** At first, you see the picture that the camera stored in the file, and can already rate and edit the photo. Arciva develops it as soon as no import is waiting, which takes several seconds for each photo on a Raspberry Pi 5. The colours can change a little at that moment. Opening, magnifying and editing are fast after that.

## Choose a camera profile

Cameras offer looks such as Classic Chrome or Vivid. A JPEG has the look built in, a RAW file does not. With a profile, you choose it afterwards.

1. Open a RAW photo in a project.
2. Choose **Edit**, then the first part, **Develop**.
3. Choose one of the pictures. They show your own photo in each profile.

![A RAW photo with the camera profiles open](images/raw-profile.webp "Each picture shows the open photo in one profile.")

- **Arciva Standard** is used if you choose nothing. It is neutral, with natural colours, and suits all cameras.
- **In camera** marks the look that was set when you took the photo. It stands right after the standard. It is not chosen by itself.
- **Show … from other cameras** adds looks of the same maker that your camera does not have.
- **≈** marks an approximation. It can come from the maker's description or from measurements transferred from a different camera.

![The photo in Arciva Standard](images/raw-standard.webp "Arciva Standard") ![The same photo in Classic Chrome](images/raw-classic-chrome.webp "Classic Chrome") ![The same photo in ACROS](images/raw-acros.webp "ACROS, black and white")

The profile comes first, and all other edits build on it. Choose it before you change exposure or colours. You can change it later without losing the other edits.

It is saved, undone, reset, copied and exported like other edits. It is also part of [your own looks](editing.md#looks). A look without a profile leaves the profile of the photo as it is. The [assistant](suggestions.md#assistant) can set it too: "Use Classic Chrome for these photos."

JPEG and other finished pictures have no profile: there, **Develop** says that there is nothing to do.

Below the profiles, you can [calibrate your camera with a color chart](color-profiles.md#calibrate-a-camera), and choose [profiles of your own films](color-profiles.md#make-the-profile-of-a-film).

## Which profiles there are

| Maker | Measured from photos | Approximated (≈), for example |
| --- | --- | --- |
| All cameras | Arciva Standard | – |
| Fujifilm | PROVIA, Classic Chrome | ASTIA, Velvia, REALA ACE, PRO Neg., Classic Neg., Nostalgic Neg., ETERNA, ACROS, Monochrome, Sepia |
| Sony | Standard, Neutral, Vivid | Portrait, Film, Instant, Soft High-key, Black & White, Landscape, Sunset |
| Canon | Standard, Fine Detail, Neutral, Faithful | Portrait, Landscape, Monochrome |
| Nikon | Standard, Neutral, Vivid, Flat | Portrait, Landscape, Monochrome, Rich Tone Portrait |

Photos from other makers use Arciva Standard. A profile comes close to the look of the camera, but does not match it exactly.

For **ASTIA, Velvia, PRO Neg. Hi, PRO Neg. Std, Classic Neg., ETERNA and ETERNA Bleach Bypass**, Arciva uses colour differences measured on a Fujifilm X-T4 by [JackalCOB](https://github.com/JackalCOB/fuji-look-charts) and published by [LightCraft](https://github.com/storytold/lightcraft). Your camera may render colours differently. You can use these profiles offline.

If a saved edit uses an earlier version, it keeps its colours. The selected profile then has **v1** before its name. On a Fujifilm photo, choose the same name without **v1** to try the new version. **Undo** brings the old one back.

If you copy a profile to a RAW photo from another maker, you still see the selected profile alongside the choices for that camera. It disappears when you choose a different profile.

## Export

Exports are developed in the same way as on the screen, with your profile and edits. For the best quality in another program, export an unchanged photo as TIFF or PNG in the original size: the file then has 16 bits per colour. All other exports have 8 bits.

If you import RAW and JPEG files of the same shot, see [RAW and JPEG pairs](choosing.md#raw-and-jpeg-pairs), and choose in the [export](exporting.md#all-settings) which of them to use.

## Cameras and files

Arciva reads the RAW files of all common makers, among them Canon, Fujifilm, Hasselblad, Leica, Nikon, OM System, Olympus, Panasonic, Pentax, Phase One, Ricoh, Samsung, Sigma and Sony, as well as the DNG files of phones and drones. [Importing photos](importing.md#supported-files) lists the file types.

| Files | What happens |
| --- | --- |
| Nikon "High Efficiency", Sigma X3F | Arciva uses the JPEG in full size that the camera stored in the file, if there is one. There are no profiles then. |
| Sony A7 V "compressed HQ" | Cannot be read yet. Lossless files of this camera are the better choice. |
| GoPro GPR | Not supported |

## If something looks wrong

**The colours of a new camera are wrong or pale.** Arciva has to know the sensor. Cameras that have just appeared may need a newer version of Arciva. Your file is not damaged, and you can use the JPEG of the camera until then.

**The photo looks different from the screen of the camera.** The camera shows its own look. Choose the profile that is marked **In camera**.

**"This RAW file cannot be developed."** Arciva cannot read the compression of this file. You see and edit the picture the camera made.

**The shadows show steps after strong brightening.** Edits work on the developed picture with 8 bits per colour. Brighten less, or export an unchanged TIFF and edit it in another program.

**An older RAW photo looks different on the screen than in the export.** Photos that were imported with version 0.47.0 or older keep their old preview, while exports use the new development. Whoever runs the server can [process them again](../backend/api.md#photos).
