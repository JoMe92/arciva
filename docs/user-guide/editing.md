# Editing

Open a photo and choose the **Edit** tab, or press `Q`. Edits are stored next to the photo as settings. They never change the image in the original file, and you can take them back at any time.

Edits belong to the project. In another project, the same photo can look different.

![An open photo with the editing tools beside it](images/edit-exposure.webp "All tools are in the Edit tab.")

## Basics

- **Saving:** Arciva saves by itself. The header shows **Saving…** and then **Saved**. Without a connection, your edits and ratings stay on this device, even if you close the page. The header then says how many photos are not saved yet, and Arciva sends them as soon as it can. If you edited the same photo on another device meanwhile, the later edit counts, and the other one is kept as a version of the photo. `Ctrl`+`S` sends them at once.
- **Undo and redo:** `Ctrl`+`Z` and `Ctrl`+`Shift`+`Z`.
- **Before and after:** hold the compare button or `B`. For both side by side, press the button next to it or `Y`, and drag the line.
- **Zoom:** double-click a place in the photo or press `Z` to see it at 100 %, where every pixel of the photo is one of the screen. A photo that is hardly larger than the screen is shown at 2.5 times its size instead. Do it again for the whole photo. `+` and `-`, the mouse wheel and the buttons on the photo zoom in steps.
- **Histogram:** it is above the tools, with how the photo was taken. In a low window it is smaller and has no room for the latter, which is also under **Info**. `H` hides it. On a phone, the button beside **Undo** shows it on the photo. It shows how much of the photo is dark (left) or bright (right), and what part is pure black or white. **Mark in photo** (`J`) shows these places: red where highlights have lost their detail, blue where shadows have.
- **Enter a value:** click or tap the number next to a slider, type, and press `Enter`. `Esc` keeps the old value. For example, when you change the brush size, the first `Esc` discards the number and a second `Esc` puts the brush away.
- When a field or slider has focus or a tool is active on the photo, `Delete` leaves the photo in the project.
- **Fine steps:** hold `Alt` while you drag a slider, and it moves ten times slower. If you reached it with `Tab`, the arrow keys move it, with `Shift` by ten steps and with `Alt` by a tenth of one.
- **Reset one value:** press the arrow next to the number. It is there as soon as the value is changed.
- **Reset everything:** **Reset all** above the tools, on a phone at the end, removes all edits of the photo with its crop. The development of a scan stays. A message offers **Undo**.
- **Several photos:** switch on **Edit all … selected photos** in the **Edit** tab to change the open photo and the selection together. If you select three and then open a fourth with the arrow keys, the panel says **Changes apply to 4 photos.** This includes sliders, looks, turning and **Reset 4 photos**. Switch **Edit all** off to change only the open photo. In the grid, the thumbnails follow the slider as you move it.
- **Copy edits:** press `C` on the finished photo, select others, and press `V`. On a computer, **Copy** and **Paste** are above the tools. In a narrow panel, look for the two sheets and the clipboard. The same actions are under **Actions** below the photos, on a phone in the menu **⋮**. A message says how many photos have changed and offers **Undo**. Crop, geometry and repairs of the other photos stay.
- **Copy only some edits:** press `Shift`+`V` instead, or choose **Paste some edits…** in the same place, and tick what you want to transfer, for example only the colours, or the crop as well. If you copied nothing but a crop or a geometry, **Paste edits** asks this too. All other edits of the photos stay as they are.

Scans of negatives and slides have one more tool, **Film development**, in the part **Develop**. It is hidden until you switch on **Analog photography** in the menu **⋮**, see [Analog photography](film.md).

## Automatic corrections

**Auto** corrects **Exposure**, **White balance**, or a tilted horizon with **Straighten**, or does all three. It works on one or many photos. In the **Edit** tab, the tools **Exposure**, **Color** and **Crop & Align** each have **Auto** beside their name. The result is a set of normal settings that you can change afterwards. `Shift`+`Q` in the grid corrects all photos. [Suggestions and AI](suggestions.md#automatic-corrections) shows examples.

If **Auto** cannot analyse some photos, the message stays on screen. **Try again** repeats the same correction only for those photos. **Undo** takes back the corrections that worked.

## Tools

| Tool | What you can change |
| --- | --- |
| **Exposure** | Exposure (up to ±4 stops), contrast, highlights, shadows, whites and blacks (the brightest and the darkest tones), and midtones. **Exposure** changes all tones, as more light would. **Midtones** makes a photo brighter or darker and leaves black and white as they are. |
| **Color** | Temperature, tint, vibrance, saturation. |
| **Crop & Align** | Aspect ratio, frame and angle. The first change, or **Crop photo**, shows the frame on the photo. Drag it, then confirm with `Enter` or **Done**, or cancel with `Esc`. Going on to another part confirms as well. **Auto** straightens the photo by its clear lines or its horizon, or says that it found none. If the walls of a building run together, it sends you to **Geometry**. In a developed scan, it finds the picture and straightens it. Both replace a crop of your own, and **Undo** in the message brings it back. |
| **Looks** | Finished styles for color, black and white and film, plus your own. You see each on your photo, and choose how strong it is. See [Looks](#looks). |
| **Camera profile** | Only for RAW photos: the look of the camera, on which all other edits build. See [RAW photos](raw.md#choose-a-camera-profile). |
| **Calibration** | Only for RAW photos: exact colours with a color chart. See [Calibrate a camera](color-profiles.md#calibrate-a-camera). |
| **Lookup Table** | The colours of a `.cube` file or of another style, with a strength. See [Lookup tables](color-profiles.md#lookup-tables). |
| **Levels** | Which tones become black, middle and white, for all colours or for one channel. With **Pick black** or **Pick white**, tap the place in the photo that should be black or white. |
| **Curves** | Brightness curve for all colours, or for red, green and blue alone. **Light** changes the brightness and keeps the colours. Press on the line and drag to bend it. Below, you can enter the values of the chosen point or delete it. With **Pick a tone in the photo**, tap a place, and its tone becomes a point. It is chosen at once, so you can drag it or type its values. |
| **HSL** | Hue, saturation and luminance of eight colours, for example only the blue of the sky. |
| **Point Color** | Only the colours similar to one that you tap in the photo. See [Change a single colour](#change-a-single-colour). |
| **Black & White** | A photo in shades of gray. For each of eight colours you choose how bright it becomes. See [Colour or black and white](#colour-or-black-and-white). |
| **Color Grading** | A colour for the dark, the middle and the bright tones, and for all, each on a colour wheel. See [Color grading](#color-grading). |
| **Split Toning** | One colour for the shadows and one for the highlights. Only for photos that have it from before, because **Color Grading** does the same and more. |
| **Detail & Denoise** | Sharpening, on request only at edges, texture (below 0 it smooths skin), clarity (below 0 it softens the photo), dehaze, noise reduction for brightness and colour, and removing purple and green fringes at edges. |
| **Grain** | The grain of a film. See [Film grain](#film-grain). |
| **Vignette** | Darker or lighter corners: amount, midpoint, roundness, feather. |
| **Geometry** | Make leaning buildings upright, with lines or by hand, and correct the distortion of a lens. See [Straighten buildings](#straighten-buildings). |

The tools are in seven parts, in the order in which most photos are edited:

| Part | Tools |
| --- | --- |
| **Develop** | Camera profile and Calibration (for RAW photos), Film development (for scans). For any other photo, there is nothing to do here |
| **Light** | Exposure, Levels, Curves |
| **Color** | For colour: Color, HSL, Point Color, Color Grading. For black and white: Black & White, Toning |
| **Crop** | Crop & Align, Geometry |
| **Detail** | Detail & Denoise, Grain, Vignette |
| **Looks** | Looks, Lookup Table |
| **Retouch**, on a phone **Layers** | [Repairs](#retouch-remove-heal-clone-and-dust), on a phone also the [layers](#layers-change-only-a-part) |

The first time, a RAW photo or a scan with film data or a film development opens at **Develop**, any other photo at **Light**. After that, Arciva remembers on this device where you were and which tools are open. A dot beside a name shows that you have changed something there.

A tool with changes has two more buttons beside its name: hold the eye to see the photo without this tool, or press the arrow to reset it. **Crop & Align** only has the arrow. **Exposure**, **Color** and **Crop & Align** also have **Auto**, see [Automatic corrections](#automatic-corrections).

On a phone, tap a part in the first row and a tool in the second, for example **Color** and then **HSL**. If either row fades at the edge, swipe it sideways to see the rest.

For a post or a story, turn the frame with the button at the end of the list: the formats are then upright, such as 4:5 and 9:16. For a ratio that is not in the list, choose **Own** and enter two numbers, for example 7 and 5, or 2.39 and 1. **Mirror** swaps left and right, **Flip** swaps top and bottom. Both keep the crop, the masks and the repairs in place, also for several selected photos.

![Cropping with a frame, aspect ratios and an angle](images/edit-crop.webp "Crop: drag the frame, or choose a ratio and an angle.")

![The tool Curves](images/tool-curves.webp "Curves") ![The tool HSL](images/tool-hsl.webp "HSL") ![The tool for colour grading](images/tool-grading.webp "Colour grading")

![The tool Looks](images/tool-looks.webp "Looks") ![The tool Detail](images/tool-detail.webp "Detail") ![The tool Vignette](images/tool-effects.webp "Vignette")

### Straighten buildings

If you photograph a house from below, its walls lean towards each other. **Geometry** in the part **Crop** makes them upright:

1. Choose **Vertical** for walls, **Horizontal** for edges that should be level, or **Both**.
2. Draw a line on the photo along an edge, and a second one along another edge. From two lines on, the photo follows. You can use up to four.
3. To place a line more exactly, tap it and drag its ends. With four lines, you can drag every end at once. A magnifier shows the place under your finger. The × in the middle of a line removes it.
4. Press **Done** below the tools. **Change lines** brings them back at any time.

- **Find lines** looks for clear edges by itself. If it finds none, it says so.
- **Strength:** at 100 %, the lines are exactly straight. A little less often looks more natural.
- **Proportions** help if a building looks squashed or stretched afterwards.
- Lines replace the angle of the crop and the sliders **By hand**: these go to 0 when the lines take effect. Change them again afterwards if you want a little more.
- The crop becomes smaller by itself, so that no empty corners stay, and grows again if you use less.
- **By hand**, there are still the two sliders for vertical and horizontal, and below them the distortion of the lens.

With the keyboard: **+ Upright line** and **+ Level line** add a line, `Tab` goes to its ends, the arrow keys move them, with `Shift` in larger steps, and `Delete` removes the line.

## Color grading

**Color Grading** shows four colour wheels at once: **Shadows**, **Midtones**, **Highlights** and **All**. The direction on a wheel is the hue, and the further the mark is from the middle, the stronger the colour. The slider **Brightness** makes these tones darker or brighter, and the arrow resets the wheel. On a phone and in a low window, the wheels are smaller, so that you see all four. Press a name for the brightness; a dot beside the name says that you have changed it.

- **For fine colours:** press the name of a wheel to make it large. There you can type hue and saturation as numbers. **All wheels** leads back.
- **Blending** says how much the tones overlap, and **Balance** whether more of them count as dark or as bright.
- **With the keyboard:** go to a wheel with `Tab`. `←` and `→` change the hue, `↑` and `↓` the saturation, with `Shift` ten times as far.

## Colour or black and white

At the top of the part **Color** you choose between **Color** and **Black & White**, on a phone in its first tool. Below it are only the tools that suit your choice. Switching loses nothing: what you changed on the other side waits there and does not act until you go back. This is also true for the wheels: the toning of a gray photo and the colour grading are kept apart. Resetting a tool never switches back to colour.

In black and white:

1. Choose a **Color filter** to start with. It works like coloured glass in front of the lens: **Yellow**, **Orange** and **Red** make a blue sky darker, each more than the one before, and **Green** makes leaves brighter.
2. Change how bright each of the eight colours becomes. Temperature and tint are under **More**, because they change which colours there are to mix.
3. Under **Toning**, tint the grays with the same wheels as in [Color grading](#color-grading), for example warm in the dark tones.

A layer has the same choice, for example to leave only one thing in colour.

- **Nothing to mix?** With a camera profile such as ACROS or Monochrome, a RAW photo has no colours any more. Choose **Use a color profile**, and the mix works. A black and white negative has no colours at all, but you can tone it. The tools for colours are gray then, except **Temperature** and **Tint**, which can still colour the grays.
- **A look such as Mono** comes after all tools of the photo and takes its colours, whatever you choose here. Toning has no effect then. **Remove the look** brings the colours back.
- **Older photos** can have changed colours and black and white at the same time. They look as before. **Set colors aside** makes the mix work alone.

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
| **Shadows**, **Midtones**, **Highlights** | How much grain these tones get. |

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

On a computer, the layers are at the top of **Edit** and stay there while you scroll. On a phone, **Layers** is the last tab. Choose a layer to open **Mask** in the first tab. A layer for the whole photo opens its sliders instead.

1. Press **New layer**, and choose what you want to edit:

| Choice | What the layer covers |
| --- | --- |
| **Object** | What you tap in the photo, such as a person or a car. |
| **Background** | All but the object that you tap. |
| **Brush** | What you paint. |
| **Gradient** | One side of the photo with a soft change, good for the sky. |
| **Circle** | An ellipse, good for faces. |
| **Brightness** | Only dark, medium or bright places. |
| **Color** | All places with the colour that you tap. |
| **Whole photo** | Everything. |

2. Do what the sentence on the photo says: tap, paint, or drag the points.
3. Use the other tools as usual. They change only the chosen layer. **Mask**, **Light**, **Color** and **Detail** change between the mask and the sliders of the layer. The brush stays ready meanwhile. Tools with a coloured edge work on the layer, and the gray ones are only for the whole photo. Crop, looks and repairs are back as soon as you choose **Photo**.

**Photo**, below all layers, is your photo itself, with how it was developed and how many tools have changed it. It cannot be moved or hidden. A tap on it leads back to the edits of the whole photo, on a phone also **Whole photo** above the tools.

To start again with the same mask, press the reset arrow beside the layer's name in **Layers**. It resets the active adjustments and restores full opacity. The mask, visibility and choice of colour or black and white stay. With **Edit all** on, the reset also applies to copies of this layer on the other photos. **Undo** brings the values back in one step.

### Portrait

1. Choose **New layer → Portrait**. Arciva looks for faces in the open photo. For a group, choose **Person 1**, **Person 2** and so on. The preview highlights that person's areas. Arciva shows up to six of the largest faces, numbered from left to right.
2. Select one or more areas. **Facial skin** leaves out the eyes, eyebrows and mouth. **Eyes**, **Eyebrows**, **Lips**, **Hair** and **Clothing** each have their own mask when found. Use **+** on the preview to check the face up close and **−** to see the whole photo again.
3. Confirm the number of layers. For example, with **Eyes** and **Lips** selected, choose **Create 2 layers**. You can now change the saturation of the **Lips** layer under **Color** without changing the eyes. **Undo** takes back the creation of all the layers together.

Check the edges, especially with overlapping people, glasses or loose hair. Use **Mask → Brush** to add or remove a little by hand. If no face is found, **New layer → Tools → Object** lets you tap what you want to edit.

Your Arciva server downloads about 22 MB of models on first use and works on its own preview. The photo stays on your server and devices. Arciva does not identify anyone or add anyone to the library's list of people. For photos stored only on a phone, Portrait becomes available once the server has the photo.

### Templates: ready layers

**New layer** has a second tab, **Templates**. One press makes a layer with a name, its edits and the right tool. The following templates wait for you to paint, drag or tap in the photo. The photo says what to do.

| Template | What to do |
| --- | --- |
| **Dodge & Burn** | Known from the darkroom, in German also as “Abwedeln & Nachbelichten”. Paint softly to make light and shadow stronger. Every stroke adds a little. **Lighten** and **Darken**, or `O`, change what the brush does. **Shadows**, **Midtones** and **Highlights** limit it to these tones, also afterwards. |
| **Darken the sky** | Drag from the top of the sky to where it ends. |
| **Brighten a face** | Drag from the middle of the face outwards. |
| **Softer skin** | Paint over the skin, and leave out eyes and lips. |
| **Clearer eyes** | Paint over the coloured part of the eyes. |
| **Bring back highlights** | Paint roughly over the bright places. The dark ones stay as they are. |
| **Mute the background** | Tap the object that keeps its colours. |

![The templates for a new layer](images/layer-templates.webp "New layer: the templates.") ![Dodge & Burn with its brush](images/dodge-burn.webp "Dodge & Burn: lighten and darken with a soft brush.")

They are layers like all others, so you can change everything about them. Their values are weak, so that one sees the photo and not the template: for more, move the sliders. Arciva remembers the brush of each template on this device. **Remove** has a strength of its own, at first 100. With a pen that feels pressure, a stroke is weaker if you press lightly.

#### Photo effects

Turn on **New layer → Templates → Photo effects** to see effects for the whole photo. **Choose visible effects** lets you keep just the ones you use. This device remembers the choice. Hiding an effect here leaves your photos and saved templates alone.

| Effect | What it does |
| --- | --- |
| **Orton glow** | Blends a bright, blurred layer over the sharp photo at 30% opacity |
| **Golden hour** | Warms the highlights and softens shadows |
| **Matte film** | Lifts the darkest tones and softens colours |
| **Bleach bypass** | Increases contrast and takes out some colour |

Choose an effect to see it straight away. It adds a layer on top and opens **Light**. Move **Opacity of the layer** to adjust the strength. Use the eye beside the layer to compare, or **Undo** to remove it. You can also add a mask to limit the effect to part of the photo.

#### Save your own variation

Open the menu **⋮** of a layer and choose **Save as a template…**. You can save this layer or all layers of the photo together. The edits, the opacity, the kind of the mask and the brush are saved. What you painted and found objects belong to the photo and stay there. Your templates are then the first ones under **New layer → Templates**, on all your devices. Their menu **⋮** renames, moves and deletes them. Layers that you made with them stay.

### Change the mask

The mask is where a layer applies. Choose the layer, then the part **Mask**, and then a tool:

- **Add** and **Remove** say what the tools do. With **Remove** and **Brush**, you erase. You can change between both as often as you like.
- Move **Soft edge** to see the brush on the photo. With the brush active, press `,` for a harder edge or `.` for a softer one, even while adjusting the light or colour. The change applies to the next strokes.
- **Object:** each tap decides by itself. Tap something that the layer does not cover yet to add it, and something that it covers to take it away, for example a tree in a gradient for the sky. **Only this part** and **The whole object** choose how much the last tap means. If neither is marked, the size is between them. Press the marked one again to go back to it.
- **Show mask**, or `M`, covers the photo in a colour where the layer applies.
- **Opacity of the layer** makes the whole layer weaker. **Strength**, beside the size of the brush, is only for the next strokes.
- Nothing happens to the mask when you only try a tool. It counts once you paint, tap, or move something.
- **More** has the rest: **Invert this area**, a second gradient or circle, an area that limits the mask, and the list of all areas. There you also choose when you see the mask, and in which colour, if red is hard to see on the photo.

In the list, the layer on top lies on the others. The eye shows or hides a layer, the small picture is its mask, and a dot says that it changes something. Drag a layer by its dots to move it, and double-click its name to change it. **⋮** has the rest: duplicate, invert or clear the mask, copy the mask of another layer, delete. [Keys for layers](shortcuts.md#in-a-project)

## Retouch: remove, heal, clone and dust

| Tool | What it does |
| --- | --- |
| **Remove** | Replaces an object with what could be behind it. Paint over it together with its shadow, or choose **Tap an object**. |
| **Heal** | Covers a spot with a similar place and fits it to the light around. |
| **Clone** | Covers a place with an exact copy of another one. |
| **Dust** | Finds the spots that dust on the sensor leaves, and covers all of them at once. |

For **Heal** and **Clone**, Arciva finds the source itself. Drag it on the photo to use another place. Tap the mark of a repair to change its opacity or delete it. The original file never changes.

**Remove** works best for small and medium things in front of an even background. Large areas get a little soft. Choose the camera profile of a RAW photo before you remove something, because the new part keeps the colours of that time.

While Arciva works, the place stays marked, and a message beside it says what happens and for how long already. **Cancel** or `Esc` stops it, and the photo stays as it was. If something fails, the message offers **Try again**. Meanwhile you can paint over the next place, which then waits for its turn.

### Remove dust

Dust on the sensor makes soft dark spots, mostly seen in the sky and with a small aperture such as f/16.

1. Open **Retouch**, choose **Dust** and press **Remove dust**. Arciva searches the photo and covers each spot with a clean place nearby. Circles show where.
2. Look at the circles. If one is around something that belongs there, such as a distant bird, tap it and press **Delete**.
3. If spots are missing, move **Sensitivity** to the right. To the left, only what is surely dust is covered. You can also paint over a spot that was missed.
4. To check the photo, turn on **Show faint spots**. It is then shown in gray with a lot of contrast, and dust that you hardly see otherwise becomes a dark spot. Tap or paint over each spot that is left, and turn it off again.

**Bring back** takes away all of these repairs, and your own ones stay. The search is made for photos of digital cameras. Dust, hairs and scratches on scans of film look different, so use **Heal** for them.

### Where this is computed

**Object** and **Remove** use models that run on your own devices, and no photo goes to another service. Phones and computers with a suitable graphics chip compute themselves, if Arciva is opened with `https`. The first time, they load the models from your server (up to 135 MB). For all others, the server computes. On a Raspberry Pi 5, looking at a photo for the first time then takes up to about 20 seconds. That begins as soon as you open the tool, so part of it is over when you tap. Further taps take one second, and removing something about 5 seconds. **Dust** is always searched for on your server, with a small model that comes with Arciva.

## Looks

A look is a finished style that lies over your own edits. Open **Edit → Looks** to see each look on your photo. Tap one to use it. Hold the eye beside **Looks** to see your own edits alone. Press the reset arrow there or tap **None** to remove the look. With **Edit all** on, each photo keeps its own edits. **Undo** brings the looks back in one step.

- **Strength**, below the pictures, makes the look weaker, down to nothing. It is there as soon as you have chosen a look. On a very small screen, it is at the end of the looks: tap the value beside the title, such as **100 %**, to get there.
- **All**, **Own**, **Color**, **Black & White** and **Film** show only the looks of this group.
- Without a connection, you can still choose a built-in look or one that has already loaded. Your other looks appear automatically when you are back online.
- If a look has a camera profile, Arciva also sets it in **Develop** for a RAW photo, and tells you. When you take the look away, the profile from before comes back, unless you have chosen another one.
- If you have set grain or a vignette yourself, yours count, and not those of the look.

**Save your own look:** when you like a result, choose **+ Save…** (**+ Save look…** where there is room). Enter a name, choose a group or **New group…**, and tick what belongs to the look, for example without the vignette. It is then available in all projects and on all devices of your account. Crop, geometry, repairs, noise reduction and layers are not part of a look, because they belong to a single photo. If you then tap the look on the same photo, the photo stays as it is: its values move from the sliders into the look. If the photo has a look already, it becomes part of the new one, just as you see it.

**Change it later:** **⋮** on the picture of your look changes its name and group, updates it with the edits of the open photo, or deletes it. Photos that have the look already stay as they are, and a deleted look is marked there with **Only in this photo**.

If the [assistant](suggestions.md#assistant) is switched on, **Look from the assistant…** develops your photo like another picture, or in the style of a photographer.

## Versions of a photo

Versions always include the whole photo. If you are editing a layer, select the photo again to use **Versions**.

To keep a result and try something else, open **Versions**, enter a name and press **Save**. The button is beside **Reset all**: above the tools on a computer, below them on a phone. Then edit on, for example in black and white, and save that under another name. A tap on a version brings all its edits back, with the crop, the repairs and the layers. Undo returns to what you had before, but edits you want to keep for good should be saved as a version first.

If the list cannot load, choose **Try again**. Saving waits until Arciva can check whether your name is already in use. You can type the next name while a save is in progress.

A version belongs to the photo in this project. If you save under a name that already exists, that version is replaced. The original photo stays as it is, and versions need almost no space. A photo can have up to 50.

An export uses the edits that the photo shows at that moment. To export several versions, choose and export one after the other.

## Turn photos

`R` turns to the right, `Shift`+`R` to the left. When the **Edit** panel is visible, the keys follow **Edit all**. The commands under **Actions** always turn the selection. Turning applies to the photo in all projects. For several photos, **Turn upright** under **Actions** turns only those that lie on their side, see [Photos that lie on their side](suggestions.md#photos-that-lie-on-their-side).
