# Interactions

What a click, a tap, a drag and a key do. The same movement of the hand does the same thing wherever it is made: that is what makes an app feel like one app.

See the rules for [input](rules.md#mouse-finger-and-keys), [editing](rules.md#editing-a-photo) and [layers](rules.md#layers-and-masks). Many of them repeat a [specification](../../openspec/specs), which is named and comes first. All keys are in the [list for users](../user-guide/shortcuts.md) and in the app behind `?`.

## Three ways in

Every function can be reached with a mouse, a finger and the keyboard (P3, KEY-1). So for every function:

| A mouse can also | A finger can also | The keyboard can also |
| --- | --- | --- |
| hover, right-click, double click, turn the wheel, hold Ctrl and Shift | hold, swipe, pinch, tap twice | press one letter |

None of these is ever the only way (INPUT-1). What a hover shows is always there on touch screens. What a right-click offers is also in a bar or a menu (MENU-7). What a swipe or a pinch does also has a button. What a letter does also has a button, whose `title` names the letter (KEY-5).

On Android, the Back button and gesture leave the innermost visible step first (P8, INPUT-6). On first launch, both return from "Connect with your server" to the choice between the phone and a server, just like "Back" on the form. While Arciva connects, the button is disabled and the form stays open even if the user goes back on the phone.

## A photo in a grid

On a desktop the project is for working on a selection. The library and trash open a photo for inspection until the user starts selecting (INPUT-2, SEL-1). The grid determines what Delete can change.

| Grid | Click on a photo | Escape with a selection | Delete with a selection |
| --- | --- | --- | --- |
| Project | Select just this photo. Double click or Enter opens it | Keep one selected photo in view and focus it. Keep the current one if selected, otherwise the first selected one | Remove from this project only, with **Undo**. The photos stay in the library and other projects |
| Library | Open it, or toggle it while selecting | End selection and show **Select** again | Move to the trash, with **Undo** |
| Trash | Open it, or toggle it while selecting | End selection and show **Select** again | Ask before deleting the selected photos for good |

Escape closes a menu or dialog first (INPUT-6). Cancelling a deletion in the trash leaves the selection intact. In the library and trash, **Select**, the circle on the tile, Ctrl + click or Shift + click start a selection. Arrow keys move the focus, Space selects and Enter opens. [Follow an example](designing.md#two-photos-in-the-library).

Other inputs in the project grid follow `photo-grid`, `keyboard-shortcuts`, `context-menus` and `mobile-photo-workflow` (INPUT-3, SEL-2, SEL-3).

| | Desktop | Phone |
| --- | --- | --- |
| Tap | | Opens the photo, or toggles it while selecting |
| Ctrl + click | Adds it to the chosen ones, or takes it out | |
| Shift + click | Chooses all from the last one to this one | |
| The circle on the tile | Always visible. Click to add or remove the photo. The last one stays selected | Appears while choosing |
| Right-click | The menu, for all chosen photos if this is one of them | |
| Holding a finger | Selects the photo on a touch screen, without a menu | Begins to choose with this photo, without a menu |
| Pinch | | More or fewer columns |
| Arrow keys, Home, End | Go to the photo beside, above, below, the first, the last. With Shift they choose | |
| 1 to 5, 0, P, X, U, 6 to 9 | Stars, pick, reject, colour label, for all chosen photos. The same key again takes it back | |
| End selection | Escape returns to one photo | **Done** ends selection |

- **With a keyboard on a narrow screen**, Ctrl + A, the arrow keys, Home and End start the same selection mode as **Select**. Shift extends a range. Keep the ticks, pressed states, live count and actions together when the window changes width (SEL-3, SEL-5, SEL-9, KEY-12). Escape ends the selection like **Done**. Without a marked tile, rating keys and Delete leave the grid alone, even if a photo was open before.
- A photo cannot be dragged. Nothing in Arciva is moved by dragging a tile.

## An open photo

| | Mouse | Finger | Keys |
| --- | --- | --- | --- |
| Next and previous photo in the library and projects | Arrows beside the position below the photo, or a click in the strip | Arrows beside the position in the header, a swipe to the side or a tap in the strip | ← → |
| Zoom | Wheel, at the place of the pointer; buttons on the photo; double click: 100 %, or back to the whole photo | Zoom buttons, pinch at the place of the fingers or tap twice | + −, and in a project Z like the double click; elsewhere 0 for the whole photo |
| Move a photo that is zoomed | Drag or use Move the view | Drag or use Move the view | Open Move the view, then arrow keys. Escape returns to its button |
| Only the photo | Button beside the zoom | Same button or one tap on the photo | F |
| Without the edits | Hold the button on the photo | Hold the button | Hold B |
| Before and after side by side | Button on the photo; drag the line | The same | Y; ← → on the line |
| Menu | Right-click | Hold | Shift + F10 |
| Leave | The way back of the screen | The same, or the back of the phone | Escape |

- Zoom goes from the whole photo to its real pixels, and keeps the place under the pointer or the fingers (INPUT-4, specification `mobile-photo-workflow`).
- In project detail, the library viewer and comparison, **Move the view** appears with the zoom controls once magnified. Each press advances half a visible width or height, stopping at the edge. Arrow keys move the view only while focus is in the open control. Keep the same zoom and the same photos. One set of buttons moves the entire comparison (INPUT-4).
- The `+` button or key multiplies the current zoom by 1.2, and `−` divides it by 1.2, up to the limits of the photo. The same step applies to all photos in a comparison (INPUT-4).
- In a project and the library, keep the zoom buttons at the bottom right on a phone too (INPUT-1). The middle button shows the scale and fits a magnified photo. Leave the overview to wide screens. In a comparison, one group zooms all photos together. It sits at the bottom right of the last photo on a desktop and in the header on a phone.
- The photo follows the finger while it swipes, and the next one is already beside it (MOTION-3).
- The [arrows](components.md#controls-on-photos) stay in sight without hovering, even without the strip or with Info or Edit open. Hide them with the other controls in "Only the photo" and while a [tool on the photo](#tools-on-the-photo) is active (INPUT-1, SCREEN-7, PHOTO-9, EDIT-9).
- Escape leaves one thing with each press, the innermost first: a menu, a dialog, a tool, "Only the photo", choosing, and at last a view that fills the window (INPUT-6). It never leaves two at once, and never something the user does not see.
- All of this is the same wherever a photo is open: in a project, in the library, in a shared gallery, while comparing (INPUT-4, PHOTO-9).

## Keys

- The keys of a page work wherever the focus is, as long as nobody writes, and no dialog or menu is open (INPUT-7, specification `keyboard-shortcuts`). They are attached with `useShortcuts`.
- After a slider was moved or a choice of a group was made with the mouse or a finger, the keys belong to the photos again. A slider or a group reached with Tab keeps the arrow keys. With focus on the slider, `4` gives the photo four stars. In its value field, `4` types a digit (EDIT-6).
- Delete never removes photos while a field or slider has focus or a tool is active on the photo. It can still delete text, a chosen point of a curve or a perspective line at its handle (INPUT-7).
- One letter means the same on every page (KEY-6). Before a letter gets a meaning, look into `shared/shortcuts.ts`: E exports, I is the info, R turns, L adds to a project, Q edits, F shows only the photo, A is the assistant.
- Lines that can be dragged (between panels, between before and after), and handles on the photo, can be focused and moved with the arrow keys.
- The same counts for tabs: after a click, the arrow keys go through the photos, and only whoever came with Tab goes through the tabs with them.

## Files from the computer

While files are dragged over a page that takes them, the whole page says what will happen: "Drop photos to import them" (INPUT-8). Dropped photos are imported; a dropped folder is listed first. Dragging is only offered on devices with a mouse, and there is always a button that does the same (specification `photo-import`).

## Editing

The panel "Edit" beside an open photo, `QuickFixPanel.tsx`.

### Order

The tools stand in seven parts, in the order of the work and the same on every device (`TOOL_TABS` and `TOOLS` in `editTools.ts`, EDIT-7, specification `photo-adjustments`):

1. **Develop:** what makes a photo out of the file: the camera profile of a RAW file and its calibration, and the development of film for those who work with it. A finished photo gets one sentence. A photo that may be a scan is never called finished: the sentence asks for it.
2. **Light:** exposure, levels, curves.
3. **Color:** first the choice between colour and black and white (`ColorOrGray.tsx`), which is always there; on a phone it stands in the first tool of each side, so that the wheels have the whole area (LAY-20). For colour: colour, HSL, point colour, colour grading. For black and white: the mix, toning. Tools that do not suit the choice are not shown, and their values do not act (`only` in `TOOLS`). Where hidden values of an older photo still act, a sentence says so and offers to set them aside (EDIT-16). A look is calculated after all of them: if it takes the colours, a sentence says so and offers to remove it, and the choice stays what the photo itself has.
4. **Crop:** crop and geometry.
5. **Detail:** detail and noise, grain, vignette.
6. **Looks:** looks and the lookup table.
7. **Layers** on a phone: what only changes a part, [layers](#layers-and-masks) and retouching. Beside a photo, the layers are above the parts, and this one is **Retouch**.

The bar has a symbol and a word for each part, and the same parts for every photo, so that nothing moves from one photo to the next. A part begins at its top when it or the photo changes (EDIT-14).

"Versions" and "Reset all" affect the whole photo. They stay in that order in every part, side by side above the tools on a desktop and one below the other after the tools on a phone. While a layer is selected, both are disabled on a desktop and left out on a phone (specification `photo-layers`).

On a desktop every tool is a section that opens and closes (`QuickFixGroup.tsx`), and the layers stand above all parts. The first tool of each part is open, the rare ones closed, and what the user opened stays open on this device. On a phone one row has the tools of the part, and only the chosen one is shown, with the photo above it (SCREEN-8). Undo and redo stand at the end of this row. "Develop" is the exception: it is done from top to bottom, so a phone shows its tools below each other as well. A tool that has changed something is marked with a dot.

A tool always has room, also with text at 200 % (LAY-14): on a desktop, all of the panel scrolls before a tool gets lower than 15 rem, and on a phone the row of the tools scrolls together with the buttons beside it.

### A slider

`SliderControl` in `QuickFixSlider.tsx`. [How it looks](components.md#slider).

| Do | Result |
| --- | --- |
| Drag | The photo follows at once (EDIT-2). Letting go is one step for undo (EDIT-5) |
| Click on the value | The value becomes a field. Enter saves, Escape discards the draft. Both return focus to the value and leave the tool open. A number outside the scale goes to the nearer end (EDIT-4, INPUT-6, KEY-2) |
| Double click on the slider, or the reset beside the value | Back to where it started (EDIT-3) |
| Tab, then arrow keys | One step, with Shift ten, with Alt a tenth |
| Hold Alt while dragging | The slider follows ten times slower |

- A value that was changed is bold, and has its reset beside it (EDIT-3).
- A scale with a middle rests there, and shows its value with a sign: "+0.35" (EDIT-1).
- A changed tool has a reset beside its title (EDIT-8). It keeps the choice between colour and black and white (EDIT-15). The eye previews the photo without that tool only while held, without saving a change. Crop has no eye because it changes the shape of the photo. See [One tool at a time](../../openspec/specs/photo-adjustments/spec.md#requirement-one-tool-at-a-time).
- **Looks** has the same reset as the first picture, **None**. Each affected photo keeps its own edits underneath the look. The [layers](#layers-and-masks) have a reset for each row. **Reset all** applies to the whole photo, including its layers, and keeps film development. It is above the tools on a desktop and at the end on a phone.
- With several photos selected, check **Edit all**. When off, only the open photo changes. When on, the selected photos change with it. If that includes an extra photo, the panel gives the actual count. [Exposure in a project](designing.md#exposure-in-a-project) shows all three cases (EDIT-20).

A control shows what the photo has now, also if a look brought it (EDIT-17). If the grain of a look is there, **Amount** has its value, and moving it keeps the film. Where there is nothing to change, its place stays empty and says what to do first.

### Undo, copy, compare

- `Ctrl+Z` takes back the last step, whatever it was: an edit, a rating, a stack. A notice says what was taken back, for an edit by the name of its tool, also on a layer. With Shift it comes again (EDIT-10, specification `keyboard-shortcuts`).
- Because every step can be taken back, nothing inside an edit asks before it deletes: not a layer, not a part of a mask, not a repair (EDIT-11, UNDO-1).
- C copies the edits of a photo, V gives them to all chosen photos as one step, and Shift + V asks which ones (EDIT-12).
- Holding B, or the button on the photo, shows the photo without its edits.

### Auto

"Auto" stands beside the title of a tool and sets its values to those that suit the photo (EDIT-13).

- It sets ordinary values, which can be changed afterwards, and is one step for undo.
- Whoever presses it wants new values. So it replaces those of the tool, also an own crop, for scans of film as for any other photo. "All corrections" and developing a scan concern more than the crop, and leave an own one.
- If the photo jumps, as after straightening, a notice says by how much, and has "Undo".
- It tells three cases apart: something changed, it fits already, nothing was found. What is not certain is not done: a photo that was turned the wrong way is worse than one that nobody turned.
- If **Auto** or film development cannot analyse a photo, the [notice](components.md#notice) stays as an alert, even when other photos changed (FB-7, SAVE-4). Say how many changed and how many could not be analysed. Keep **Undo** for the changes alongside **Try again** for the missing results. A photo that needed no correction already has a result (EDIT-13).

### Tools on the photo

Cropping, the brush of a mask, the handles of a gradient, picking a colour, retouching: for a while, the pointer on the photo does something else than moving the photo (EDIT-9).

| | Rule |
| --- | --- |
| Start | A button in the panel, which stays pressed while the tool is on (BTN-9). Only one tool is on at a time |
| What the pointer will do | Is shown before the press: a ring in the size of the brush, a cross for picking, handles of 44 px for what can be dragged |
| Meanwhile | The pointer opens no menu and a swipe cannot change photos. Zooming still works. Keys that would change the photo are off. Arrow keys move the focused handle or control. They never open another photo, even after a tap or click. Home and End do not change photos either |
| End | Escape, the same button again, closing the section or panel, switching away from its controls, or opening another photo ends the tool. What was drawn stays. Returning leaves the tool off, so Escape has no hidden tool to close (INPUT-6) |
| Result | Every stroke or drag counts at once and is one step for undo |

**Repairs** keep their small dots and outlines. Each mark, including a speck of dust, has a target of at least 44 × 44 px (INPUT-9). The source of a repair can be dragged or moved with the arrow keys. Zooming separates marks that are close together.

**The mask brush** stays ready while adjusting the same layer in another part of the panel (specification `photo-layers`). Closing the panel ends it too.

Cropping is the exception, because a crop is only good as a whole: it has "Done" and "Cancel", Enter and Escape, and is one step (specification `photo-crop`). While cropping, the photo is shown whole, the rest is dimmed, and the controls stay where they are, in the part "Crop" of the panel. The photo keeps its place too (EDIT-14): what is below it on a desktop becomes pale and keeps its room. How it starts and ends is a bar at the lower edge of the panel, `CropBar`, which does not scroll and is there before the frame is. "Done" always shows its word. The buttons beside it (`BarButton`) show only their symbol where the words do not fit, such as with text at 200 %. With large text or little height, the bar does not stay fixed (EDIT-18): `useLowHeight` measures the panel in rem, and below 18 rem on a phone, the parts, the tools and the bar scroll together, with the bar after the tools. Going on to another part confirms the crop.

**The keyboard** follows a tool with "Done" (EDIT-19), because the pressed button is gone when it starts and when it ends. At the start, the focus goes to what lies on the photo, such as the frame or the lines. After "Done", "Cancel" or Escape, it goes to the button that starts the tool again, such as "Change crop" or "Change lines". Who starts the tool with another control, such as a ratio or the angle, keeps the focus there: `focusIfLost` in `shared/focus.ts`.

Buttons in the header that would change photos wait: they are disabled and keep their place, so that nothing beside them moves (EDIT-14).

### Lines on the photo

`LinesOnPhoto.tsx` and `PerspectiveControls.tsx`, in "Geometry". Lines along edges of a building that should be upright or level, two to four of them.

- **Drawing:** a cross shows that a press draws. An upright line is drawn through, a level one is dashed, both white with a dark halo. A short press draws nothing, and a second finger zooms instead.
- **Dragging an end:** the photo stands still and follows when the end is released, or when another photo is opened meanwhile. If it followed at once, the edge would run away from the finger. A round magnifier (132 px, 2.5 times) shows the place beside the finger, and a grid lies over the photo. The grid is also there while a slider for the perspective moves.
- **Ends outside of the picture:** straightening can move an end out of sight. Its handle then stands where the line leaves the photo.
- **What will be cut off** is dimmed, as while cropping. The crop itself follows by itself and leaves no empty corners.
- **Without a pointer:** buttons in the panel add a line. An arrow key moves an end by 0.2 % of the photo, with Shift by 1 %. Delete removes the line, as does the cross in its middle.
- **The panel keeps its size:** the sentence that says what to do has room for three lines, and controls that do nothing yet are disabled and not hidden. The same sentence says what is wrong, if lines contradict each other or "Find lines" finds none, and that the angle and the sliders went to 0 because lines replace them.
- **Start and end** are a bar at the lower edge of the panel, `LinesBar`, like the one of the crop: "Remove lines" and "Done" stay in sight while the tools scroll. With little room, it scrolls along (EDIT-18).
- **Only the chosen line can be moved.** A tap on a line chooses it, also an arrow key on one of its ends. It is thicker, its ends are filled and can be taken in 44 px. A line that was just drawn is not chosen, because the next one often begins at its corner: a press there draws. With four lines, every end can be taken. The bar for the zoom is away while lines are drawn.

## Layers and masks

`LayersTool.tsx`. A layer is a set of edits that only counts where its mask is. The photo below all layers is "Photo".

```text
┌──────────────────────────────────────┐
│ Layers                 [+ New layer] │   always in sight while editing
│ ◉ Sky                         80 %  ⋮│   the chosen layer is marked
│ ◉ Face                       100 %  ⋮│   the list scrolls in itself
│ ▓▓▓ Photo                            │   the photo in color, always last
│ ▓▓▓ RAW · Arciva Standard  5 changes │
├──────────────────────────────────────┤
│ [Mask] Light  Color  Detail          │   one of them has the rest of the panel
│ Brush Object Gradient Circle  …      │   tools with an icon and a word
│ [Add|Remove]    ● Show mask    More  │
│ Size       ━━━━●━━━━            12 % │   three lines for the chosen tool
│ Soft edge  ━━●━━━━━━            50 % │
│ Strength   ━━━━━━━━●           100 % │
├┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┤
│ Opacity of the layer  ━━━━━●   100 % │   apart from them, the layer
└──────────────────────────────────────┘
```

- **Where the list stays** (LAYER-1). On a wide screen the list stays above the tools while they scroll. On a phone the last part, "Layers", holds the list. Choosing a layer opens the first part, "Mask", or the sliders for a whole-photo layer. Both "Mask" and "Layers" stay in sight without scrolling the row of tabs.
- **The list** has one row for each layer, the top one first, and "Photo" last. A row shows whether the layer counts, its name and its opacity. A click on the name chooses the layer, a click on "Photo" the whole photo (LAYER-2).
- **The photo is the foundation.** It is no layer, so it looks different: a real picture in color, a stronger area, how it was developed and how many tools have changed it. It has no handle, no eye and no menu (LAYER-9).
- **A new layer begins with a question,** "What do you want to edit?", and not with the name of a tool. Each answer has a short explanation (LAYER-10).
- **Ready layers** are the second tab of that question and not a menu of their own, with those of the user first. Their values are weak: one sees the photo, not the template. Each says what it does and with which tool, with a small picture of the open photo if the effect can be seen in it. A local adjustment waits for the first gesture, with a line saying what to do. The optional **Photo effects** switch reveals effects for the whole photo. Choosing one adds a layer immediately and opens **Light** with its opacity first. **Choose visible effects** changes the list on this device and leaves edits alone (LAYER-16).
- **Room for the sliders.** The mask is a part of its own before "Light", with the same name and the same tools on a phone and beside a photo. So only the list is always in sight, and most of the panel is left to what the user does now. Taking a tool for the mask opens it, and the brush stays ready in the other parts (LAYER-13).
- **Nothing moves.** Choosing another layer, tool or mask leaves the list and the tools as high as they were. What does not fit is under "More" (LAYER-11). The list is as high as its layers, without an empty row. With more than two of them, a high window shows three or four rows and cuts the last one, so that one sees that there are more. So only a new or a deleted layer can move what is below.
- **Trying a tool changes nothing.** Its handles are on the photo at once, but the mask gets an area only when it is moved, set or painted. What was not used is gone when the tool ends (LAYER-14).
- **What belongs to the layer and what belongs to the tool stand apart.** The strength of the brush stands with its size, and "Opacity of the layer" has its full name and a line above it (LAYER-15).
- **What to do on the photo** is said on the photo, until it has been done once (LAYER-12). The panel does not repeat it, also not while an object is searched: it shows the tools for the mask, disabled, so that nothing jumps when the layer comes. A hidden layer says so in the same place, with "Show", also while somebody paints on it.
- **What the sliders change** is always said: the panel names the chosen layer, and one press leads back to the whole photo. What does not work on a layer, such as the crop or the grain, is not offered there (LAYER-3).
- **The mask** can be seen on the photo while it is made, and can be shown and hidden at any time, with one press and with a key (LAYER-4).
- **The brush** adds or removes: two states of one tool. Its size, its soft edge and its strength can be changed without leaving the photo (LAYER-5). While they change, the brush is shown in the middle of the photo, as a finger has no cursor. However often it changes between both, it needs no more than two areas (`paintMask` in `layerState.ts`). Without room for a stroke, the photo says so, and nothing is painted.
- **A new layer** is chosen at once, its tool is on, and its mask is shown: the next movement of the hand already paints (LAYER-6).
- **Reset values** beside a layer's name returns its active adjustments and opacity to their defaults. The mask, visibility, colour mode and place in the list stay. With **Edit all** on, reset only copies of that layer on the other photos. Keep each photo’s other layers and undo the reset in one step (LAYER-7, EDIT-20). The eye in this row switches visibility until pressed again. **Delete layer** stays in the row menu and offers **Undo** (EDIT-8, EDIT-11).
- **Layers** save automatically and support `Ctrl+Z`. Layers with painted or detected areas stay with their photo when copying edits (LAYER-7, [photo-layers](../../openspec/specs/photo-layers/spec.md)).
- **Limits** are said before they are reached: the button to add is disabled and says why (LAYER-8, BTN-6).
- A mask is made of areas that add, take away or intersect. The kinds are object, brush, gradient, circle, brightness and colour (specification `photo-layers`). Beside the tools there is only "Add" and "Remove"; the list of areas is under "More".
- An object is found with one click on it. A click adds what the layer does not cover, and takes away what it covers, so "Add" and "Remove" are gone meanwhile. "+" and "−" on the photo say what the layer covers since then, also for an object that it leaves out. With the keyboard, the arrow keys move a cross, and Enter taps. "Only this part" and "The whole object" say how much was meant.
- With the keyboard, the focus goes to the photo when a tool is chosen, to its cross or its first handle, and back to the tool when it ends (`useToolFocus` in `toolFocus.ts`). After a click it stays where it is. Arrow keys show other photos again once the tool ends.
- Deleting, duplicating and inverting are in the menu of the layer, as they are needed rarely.
- The order of layers is changed by dragging the handle of a row, or with the arrow keys on it.
- `B` paints with the brush, `E` takes away with it, and `Alt` changes between both while it is held. `M` shows or hides the mask and `O` changes between lightening and darkening in Dodge & Burn.
- With a mask or repair brush active, `[` and `]` change its size. Accept the brackets also on keyboards that need AltGr. Browsers can report AltGr as Ctrl + Alt. Only the two bracket characters have this exception. Keep plain Alt with a bracket for the left panel.
- For a mask brush, a comma (`,`) makes its edge harder and a period (`.`) makes it softer. The preview appears on the photo without moving focus or opening "Mask" over another part. In a number field both marks belong to the number (`useLayerKeys.ts`, LAYER-5, INPUT-7).

## Panels

The panels beside the photo of a project can be collapsed to a rail and made wider or narrower: with their arrow, by dragging the line between panel and photo, by a double click on that line, and with the keyboard on the line. What the user chose is kept on this device (SCREEN-9).

Tab to either divider. Left and Right move the line in the same direction as a drag. Enter or Space collapses the panel or restores its width. On a collapsed panel, moving the line towards the photo restores the panel. Keep focus on the divider and leave the photo and selection alone, even at the edge or with Shift held (INPUT-7, KEY-2).
