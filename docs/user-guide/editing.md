# Editing

Open a photo and choose the **Edit** tab, or press `Q`. Edits are stored next to the photo as settings. They never change the image in the original file, and you can take them back at any time.

Edits belong to the project. In another project, the same photo can look different.

![An open photo with the editing tools beside it](images/edit-exposure.webp "All tools are in the Edit tab.")

## Basics

- **Saving:** Arciva saves by itself. The header shows **Saving…** and then **Saved**. Without a connection, your edits and ratings stay on this device, even if you close the page. The header then says how many photos are not saved yet, and Arciva sends them as soon as it can. If you edited the same photo on another device meanwhile, the later edit counts, and the other one is kept as a version of the photo. `Ctrl`+`S` sends them at once.
- **Undo and redo:** `Ctrl`+`Z` and `Ctrl`+`Shift`+`Z`.
- **Before and after:** hold the compare button or `B`. For both side by side, press the button next to it or `Y`, and drag the line.
- **Zoom:** double-click a place in the photo or press `Z` to see it at 100 %, where every pixel of the photo is one of the screen. A photo that is hardly larger than the screen is shown at 2.5 times its size instead. Do it again for the whole photo. `+` and `-`, the mouse wheel and the buttons on the photo zoom in steps.
- **Histogram:** it is above the tools, with how the photo was taken. `H` hides it. On a phone, the button beside **Undo** shows it on the photo. It shows how much of the photo is dark (left) or bright (right), and what part is pure black or white. **Mark in photo** (`J`) shows these places: red where highlights have lost their detail, blue where shadows have.
- **Enter a value:** click or tap the number next to a slider, type, and press `Enter`. `Esc` keeps the old value.
- **Fine steps:** hold `Alt` while you drag a slider, and it moves ten times slower. If you reached it with `Tab`, the arrow keys move it, with `Shift` by ten steps and with `Alt` by a tenth of one.
- **Reset one value:** press the arrow next to the number. It is there as soon as the value is changed.
- **Reset everything:** **Reset all** above the tools, on a phone at the end, removes all edits of the photo with its crop. The development of a scan stays. A message offers **Undo**.
- **Several photos:** select them and switch on **Edit all … selected photos** in the **Edit** tab. Your next changes then apply to all of them, and the line below says to how many. **Reset … photos** then removes the edits of all these photos. In the grid, you see the result on all thumbnails while you move a slider.
- **Copy edits:** press `C` on the finished photo, select others, and press `V`. Both are also above the tools and under **Actions** below the photos, on a phone in the menu **⋮**. A message says how many photos have changed and offers **Undo**. Crop, geometry and repairs of the other photos stay.
- **Copy only some edits:** press `Shift`+`V` instead, or choose **Paste some edits…** in the same place, and tick what you want to transfer, for example only the colours, or the crop as well. All other edits of the photos stay as they are.

Scans of negatives and slides have one more tool, **Film development**, in the part **Develop**. It is hidden until you switch on **Analog photography** in the menu **⋮**, see [Analog photography](film.md).

## Automatic corrections

**Auto** corrects **Exposure**, **White balance**, or a tilted horizon with **Straighten**, or does all three. It works on one or many photos. In the **Edit** tab, the tools **Exposure**, **Color** and **Crop & Align** each have **Auto** beside their name. The result is a set of normal settings that you can change afterwards. `Shift`+`Q` in the grid corrects all photos. [Suggestions and AI](suggestions.md#automatic-corrections) shows examples.

## Tools

| Tool | What you can change |
| --- | --- |
| **Exposure** | Exposure (up to ±4 stops), contrast, highlights, shadows, whites and blacks (the brightest and the darkest tones), and brightness, which leaves black and white as they are. |
| **Color** | Temperature, tint, vibrance, saturation. |
| **Crop & Align** | Aspect ratio, frame and angle. The first change, or **Crop photo**, shows the frame on the photo. Drag it, then confirm with `Enter` or **Done**, or cancel with `Esc`. Going on to another part confirms as well. **Auto** straightens the horizon. In a developed scan, it finds the picture and straightens it. |
| **Looks** | Finished styles for color, black and white and film, plus your own. You see each on your photo, and choose how strong it is. See [Looks](#looks). |
| **Camera profile** | Only for RAW photos: the look of the camera, on which all other edits build. See [RAW photos](raw.md#choose-a-camera-profile). |
| **Calibration** | Only for RAW photos: exact colours with a color chart. See [Calibrate a camera](color-profiles.md#calibrate-a-camera). |
| **Lookup Table** | The colours of a `.cube` file or of another style, with a strength. See [Lookup tables](color-profiles.md#lookup-tables). |
| **Levels** | Which tones become black, middle and white, for all colours or for one channel. |
| **Curves** | Brightness curve for all colours, or for red, green and blue alone. **Light** changes the brightness and keeps the colours. Press on the line and drag to bend it. Below, you can enter the values of the chosen point or delete it. |
| **HSL** | Hue, saturation and luminance of eight colours, for example only the blue of the sky. |
| **Point Color** | Only the colours similar to one that you tap in the photo. See [Change a single colour](#change-a-single-colour). |
| **Black & White** | A photo in shades of gray. For each of eight colours you choose how bright it becomes. |
| **Color Grading** | A colour for the dark, the middle and the bright tones, or for all, chosen on a colour wheel. |
| **Split Toning** | One colour for the shadows and one for the highlights. Only for photos that have it from before, because **Color Grading** does the same and more. |
| **Detail & Denoise** | Sharpening, on request only at edges, texture (below 0 it smooths skin), clarity (below 0 it softens the photo), dehaze, noise reduction for brightness and colour, and removing purple and green fringes at edges. |
| **Grain** | The grain of a film. See [Film grain](#film-grain). |
| **Vignette** | Darker or lighter corners: amount, midpoint, roundness, feather. |
| **Geometry** | Correct leaning lines and the distortion of a lens. |

The tools are in seven parts, in the order in which most photos are edited:

| Part | Tools |
| --- | --- |
| **Develop** | Camera profile and Calibration (for RAW photos), Film development (for scans). Any other photo is finished, and there is nothing to do here |
| **Looks** | Looks, Lookup Table |
| **Light** | Exposure, Levels, Curves |
| **Color** | Color, HSL, Point Color, Black & White, Color Grading, Split Toning |
| **Crop** | Crop & Align, Geometry |
| **Detail** | Detail & Denoise, Grain, Vignette |
| **Retouch** | [Repairs](#retouch-remove-heal-clone-and-dust), on a phone also the [layers](#layers-change-only-a-part) |

Arciva remembers on this device where you were and which tools are open. A dot beside a name shows that you have changed something there.

A tool with changes has two more buttons beside its name: hold the eye to see the photo without this tool, or press the arrow to reset it. **Crop & Align** only has the arrow. **Exposure**, **Color** and **Crop & Align** also have **Auto**, see [Automatic corrections](#automatic-corrections).

On a narrow phone, the bar of the parts fades out at the side where it goes on. Swipe to see the others.

For a post or a story, turn the frame with the button at the end of the list: the formats are then upright, such as 4:5 and 9:16. For a ratio that is not in the list, choose **Own** and enter two numbers, for example 7 and 5, or 2.39 and 1. **Mirror** swaps left and right, **Flip** swaps top and bottom. Both keep the crop, the masks and the repairs in place, also for several selected photos.

![Cropping with a frame, aspect ratios and an angle](images/edit-crop.webp "Crop: drag the frame, or choose a ratio and an angle.")

![The tool Curves](images/tool-curves.webp "Curves") ![The tool HSL](images/tool-hsl.webp "HSL") ![The tool for colour grading](images/tool-grading.webp "Colour grading")

![The tool Looks](images/tool-looks.webp "Looks") ![The tool Detail](images/tool-detail.webp "Detail") ![The tool Vignette](images/tool-effects.webp "Vignette")

## Film grain

**Detail → Grain** gives a photo the grain of a film. Choose a kind of film first: **Black & White**, **Color negative**, **Slide** or **Cinema**. Each film is shown on a small part of your own photo at 100 %, in the way it looks after a tap. **None** takes the grain away. If you choose the same film again, it comes back with your settings, as long as Arciva stays open.

The films under **Black & White** also suit a color photo: only their grain is used, and the colors stay. A black and white photo without grain opens with them, any other photo with the kind of film you used last. In a black and white photo, the grain of every film is gray.

| Setting | What it does |
| --- | --- |
| **Amount** | How strong the grain is. Each film starts with an amount that suits it. Once you have changed it, other films keep yours. |
| **Size** | How large it is, compared with that of the film. |
| **Roughness** | From even to uneven, with clumps. Under **More**, like all below. |
| **Film format** | 35 mm, medium or large. On a larger film, the same grain is smaller in the photo. |
| **Color share** | From gray grain to grain in many colours. |
| **Shadows**, **Middle**, **Highlights** | How much grain these tones get. |

- **Judge grain at 100 %.** The whole photo on the screen is much smaller than it really is, and shows only a little of a fine grain. **Show at 100%** zooms there.
- The grain belongs to the photo and not to its size: the preview, the zoomed photo and the export show the same grain. If you crop a photo, its grain becomes larger, as with film.
- Each photo has a pattern of its own. It keeps it when you paste the edits of another photo.
- If the grain comes from a look, the tool says so and shows its film and strength. What you choose or change there takes its place, and **Use the grain of the look** brings it back.
- **Simple** is the grain from before, fine, medium or coarse. Its size counts in pixels, so it looks coarser in the preview than in a large export. Photos that have it do not change.

The names say what kind of film is meant. They follow no product, because none was measured.

## Change a single colour

1. Open **Point Color** and choose **Take a color**.
2. Tap the colour in the photo.
3. Change its hue, saturation and brightness. **Range** says how different a colour may be to change as well.

**Even out** makes similar colours more alike, for example red spots on skin. A photo can have up to eight colours. On a layer, the tool changes only the colours inside its mask.

## Layers: change only a part

A layer has its own exposure, colours, levels, curves, HSL, point colours, black and white, colour grading, split toning and details, and applies them only where its mask is. A photo can have up to 16 layers.

On a computer, the layers are at the top of **Edit** and stay there while you scroll. On a phone, they are the tool **Layers**.

1. Press **+**. This makes a layer that applies nowhere yet, and the brush is ready. The arrow beside it has two other ways to begin: a layer that is filled, and **Tap an object**.
2. Paint on the photo, or choose another tool for the mask:

| Tool | What it covers |
| --- | --- |
| **Brush** | What you paint. |
| **Eraser** | Takes it away again. On a filled layer or a gradient, it makes a hole. |
| **Linear gradient** | One side of the photo with a soft change, good for the sky. |
| **Radial gradient** | An ellipse, good for faces. |
| **Brightness** | Only dark, medium or bright places. |
| **Color** | All places with the colour that you tap. |
| **Object** | What you tap in the photo, such as a person or a car. Tap again to add places, or choose **Take away**. **Smaller** and **Larger** switch between a part and the whole. |

3. Use the other tools as usual. They change only the chosen layer. Those with a coloured edge work on it, and the gray ones are only for the whole photo. **Photo**, below the layers, leads back to the whole photo. On a phone, only the tools that work on a layer are shown then, and **Whole photo** above them leads back.

In the list, the layer on top lies on the others. The check mark shows or hides a layer, the small picture is its mask, and a dot says that it changes something. Drag a layer by its dots to move it, and double-click its name to change it. **⋮** has the rest: duplicate, invert or clear the mask, copy the mask of another layer, delete.

The button with the ellipse, or `M`, decides when you see the mask: always, only while you change it, or never. Choose another colour there if red is hard to see on the photo.

Under **Mask parts**, a mask can have several parts with **Add area**, **Subtract** and **Intersect**, for example a gradient for the sky without the tree in front of it. The opacity makes a whole layer weaker. [Keys for layers](shortcuts.md#in-a-project)

## Retouch: remove, heal, clone and dust

| Tool | What it does |
| --- | --- |
| **Remove** | Replaces an object with what could be behind it. Paint over it together with its shadow, or choose **Tap an object**. |
| **Heal** | Covers a spot with a similar place and fits it to the light around. |
| **Clone** | Covers a place with an exact copy of another one. |
| **Dust** | Finds the spots that dust on the sensor leaves, and covers all of them at once. |

For **Heal** and **Clone**, Arciva finds the source itself. Drag it on the photo to use another place. Tap the mark of a repair to change its opacity or delete it. The original file never changes.

**Remove** works best for small and medium things in front of an even background. Large areas get a little soft. Choose the camera profile of a RAW photo before you remove something, because the new part keeps the colours of that time.

### Remove dust

Dust on the sensor makes soft dark spots, mostly seen in the sky and with a small aperture such as f/16.

1. Open **Retouch**, choose **Dust** and press **Remove dust**. Arciva searches the photo and covers each spot with a clean place nearby. Circles show where.
2. Look at the circles. If one is around something that belongs there, such as a distant bird, tap it and press **Delete**.
3. If spots are missing, move **Sensitivity** to the right. To the left, only what is surely dust is covered. You can also paint over a spot that was missed.
4. To check the photo, turn on **Show faint spots**. It is then shown in gray with a lot of contrast, and dust that you hardly see otherwise becomes a dark spot. Tap or paint over each spot that is left, and turn it off again.

**Bring back** takes away all of these repairs, and your own ones stay. The search is made for photos of digital cameras. Dust, hairs and scratches on scans of film look different, so use **Heal** for them.

### Where this is computed

**Object** and **Remove** use models that run on your own devices, and no photo goes to another service. Phones and computers with a suitable graphics chip compute themselves, if Arciva is opened with `https`. The first time, they load the models from your server (up to 135 MB). For all others, the server computes. On a Raspberry Pi 5 the first tap in a photo then takes about 20 seconds, further ones one second, and removing something about 5 seconds. **Dust** is always searched for on your server, with a small model that comes with Arciva.

## Looks

A look is a finished style that lies over your own edits. Open **Edit → Looks**: each look is shown on your photo. Tap one to use it, and tap **None** to take it away again. All your sliders stay where they are, and you can go on editing afterwards.

- **Strength**, below the pictures, makes the look weaker, down to nothing.
- **All**, **Own**, **Color**, **Black & White** and **Film** show only the looks of this group.
- If a look has a camera profile, Arciva also sets it in **Develop** for a RAW photo, and tells you. The profile stays when you take the look away.
- If you have set grain or a vignette yourself, yours count, and not those of the look.

**Save your own look:** when you like a result, choose **+ Save…**. Enter a name, choose a group, and tick what belongs to the look, for example without the vignette. It is then available in all projects and on all devices of your account. Crop, geometry, repairs, noise reduction and layers are not part of a look, because they belong to a single photo. If you then tap the look on the same photo, the photo stays as it is: its values move from the sliders into the look.

**Change it later:** **⋮** on the picture of your look changes its name and group, updates it with the edits of the open photo, or deletes it. Photos that have the look already stay as they are.

If the [assistant](suggestions.md#assistant) is switched on, **Look from the assistant…** develops your photo like another picture, or in the style of a photographer.

## Versions of a photo

To keep a result and try something else, open **Versions**, enter a name and press **Save**. The button is beside **Reset all**: above the tools on a computer, below them on a phone. Then edit on, for example in black and white, and save that under another name. A tap on a version brings all its edits back, with the crop, the repairs and the layers. Undo returns to what you had before, but edits you want to keep for good should be saved as a version first.

A version belongs to the photo in this project. If you save under a name that already exists, that version is replaced. The original photo stays as it is, and versions need almost no space. A photo can have up to 50.

An export uses the edits that the photo shows at that moment. To export several versions, choose and export one after the other.

## Turn photos

`R` turns to the right, `Shift`+`R` to the left. Turning applies to the photo in all projects. For several photos, **Turn upright** under **Actions** turns only those that lie on their side, see [Photos that lie on their side](suggestions.md#photos-that-lie-on-their-side).
