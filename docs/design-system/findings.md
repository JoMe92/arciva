# Findings

What did not fit in the interface, which rule it breaks, and what keeps it from coming back. [How to enter something](README.md#when-you-find-something)

- **Weight:** *high* – somebody cannot go on, loses something, or is misled. *Medium* – costs time or trust. *Low* – looks untidy.
- **Guard:** the test that fails when it comes back. "Eye" means that only a person can see it.
- A finding moves to [Repaired](#repaired) and keeps its number. No number is used again.
- **Rule:** the number of the [rule](rules.md) that is broken, and the place where it is explained.
- D60 to D81 come from a comparison of all screens in the code, in December 2026. They were read in the code, and samples of them were checked there. None was looked at on a screen yet.
- D186 to D201 and D205 to D209 come from a look at all screens outside of the edit panel on 27 December 2026, on six sizes, with the running application. Shared galleries, the page for visitors, the assistant and people were left out. D202 to D204 and D210 to D218 come from the reviews after it.
- D280 to D285 come from the visitor review on 30 December 2026 at `9b7ddb3e5`. It used a test gallery on the development server and compared the first view at five sizes.

## Open

### Sharing a gallery

**Partial review** of the German sharing form on 30 December 2026 at `a6df1c6be`, in Chromium at 1440 × 900 in the light theme. The isolated test captured the options sent by the form to a simulated service. Saved permissions and visitor access remain unverified.

All six findings are open. The linked [cases](review-sharing.md#required-cases) give the acceptance criteria. Assignment, target dates or versions, fixes and independent verification are pending.

| No. | Weight | What | Rule |
| --- | --- | --- | --- |
| D293 | High | After enabling full-size downloads, the selected “Only show photos” preset still promises no download button. The form submits full-size downloads. | FORM-17 · [T05](review-sharing.md#required-cases) |
| D294 | High | Starting with comments off, turning photo selection on and off leaves comments and marking places enabled in the submitted options. | P5, FORM-17 · [T06](review-sharing.md#required-cases) |
| D295 | Medium | At 1440 × 900, enabling downloads moves the next permission by 108 px. Turning selection off at the bottom moves the checkbox just pressed by 98 px. | LAY-17 · [T03 and T04](review-sharing.md#measuring-movement) |
| D296 | Medium | When the list of existing galleries arrives, the gallery selector moves the first question by 82 px. | FB-4, LAY-17 · [T08a](review-sharing.md#required-cases) |
| D297 | Medium | When the storage estimate arrives, it moves the photo selection row by 28 px. | FB-4, LAY-17 · [T08b](review-sharing.md#required-cases) |
| D298 | Medium | From Title onwards the message, access settings, permissions and storage information run together at the same spacing without section headings. Reviewing the visitor permissions requires scanning unrelated fields. | LAY-15 · [T09](review-sharing.md#required-cases) |

### Shared gallery for visitors

[PR #690](https://github.com/JoMe92/arciva/pull/690) implements the fixes and regression checks for D280–D285. The [visitor audit](../../tools/ux-audit/README.md#first-visit-to-a-shared-gallery) uses simulated responses. Independent verification on the integrated revision is pending. A reviewer and target date have yet to be assigned.

| No. | Weight | Finding | Rule | Checks | Acceptance criteria |
| --- | --- | --- | --- | --- | --- |
| D280 | Medium | A gallery banner showed only 20% of a portrait at 1440 × 900. Visitors had to scroll past the instructions to open the photo | P1, PHOTO-12 · [Shared gallery for visitors](screens.md#shared-gallery-for-visitors) | `VisitorPage.test.tsx`, Audit, Eye | Open the full portrait without scrolling at all five widths. |
| D281 | High | “Selected 0” told visitors to tap a circle on a photo when all photos were hidden. They could start selecting with no photos in sight | FB-12 · [Empty page](components.md#empty-page) | `VisitorPage.test.tsx` | Clear the empty filter and open a photo directly. |
| D282 | Medium | “Send comment”, “Send selection” and “Done” could all be filled on the visitor page | P2, BTN-1, BTN-11 · [Button](components.md#button) | `VisitorPage.test.tsx`, Audit, Eye | Check that only one main action is filled while selecting and writing. |
| D283 | Medium | At 360 px a long studio name cut off the verb on the German button for sending a selection | WORD-8 · [Text](foundations.md#text) | `VisitorPage.test.tsx`, Eye | Read the complete action at 360 px and the full recipient in the confirmation. |
| D284 | Medium | When the cover failed to load, visitors saw a blank area with a broken image symbol and no way to retry | PHOTO-7 · [Cards and tiles](components.md#cards-and-tiles) | `VisitorPage.test.tsx` | Retry the failed preview and open the photo. |
| D285 | Low | The visible label of the gallery comment field disappeared as soon as the visitor started typing | FORM-1, FORM-15 · [Fields](components.md#fields) | `VisitorPage.test.tsx`, Eye | Read the field label while typing. |

### Earlier reviews

| No. | Weight | What | Rule |
| --- | --- | --- | --- |
| D26 | Medium | A shared gallery does not say who shares it, and the open photo has no buttons for the next one | P8, INPUT-1 · [Feedback](patterns.md#feedback) |
| D27 | Medium | The menu ⋮ of an open photo on a phone has 20 entries | MENU-5 · [Menu](components.md#menu): about 12 |
| D29 | Medium | What is chosen among segments looks different in settings (filled), in a bar (sand) and in tabs (white) | FORM-5 · [Segments](components.md#segments) |
| D30 | Medium | An open photo looks different in the library (black, own buttons) and in a project (gray, panels) | PHOTO-9 · [Photos](patterns.md#photos) |
| D31 | Medium | "Analyze 729 photos from before" does not say how long it takes and how much of the plan it uses | AI-7 · [Suggestions of the AI](patterns.md#suggestions-of-the-ai) |
| D33 | Low | "Comparing your photos…" shows no progress | FB-3 · [Progress](components.md#progress) |
| D34 | Low | With a suggestion of the AI, the stars on a phone are 32 px wide, and the bar gets a second row | SPACE-2 · [Distances](foundations.md#distances) |
| D36 | Low | Beside the assistant, a project of 1440 px has four columns, and the grid only two photos side by side | LAY-13 · [Layout](patterns.md#layout) |
| D38 | Low | Outlines of fields and the track of the slider have a contrast of 1.4. A darker line would change the look everywhere, so this is undecided | KEY-8 · [Colours](foundations.md#colours) |
| D40 | Low | Fields with 8 and 14 px radius in several dialogs | SHAPE-1 · [Fields](components.md#fields) |
| D42 | Low | Older colours with a value behind the comma, buttons from single classes, levels as numbers | COL-2, BTN-2, SHAPE-3 · [Limits](#limits) |
| D43 | Low | In the app for Android, a download that fails shows the alert of the system (`downloads.ts`) | FB-11 · [Feedback](patterns.md#feedback) |
| D60 | Medium | Settings, the user guide and logging out are in a menu on the pages of the app and in a project, with a button for the settings where there is room, and missing in the editor of a collage. On a phone with an open photo, the guide and logging out are gone | SCREEN-2 · [Where things live](screens.md#where-things-live) |
| D61 | Low | In the editor of a collage, "Export" stands behind the assistant, and on an upright phone the progress of an import has no place in the header | SCREEN-1 · [The frame](screens.md#the-frame) |
| D62 | Medium | Filters are a popover in a project and on the page of projects, and a block above the photos in the library. The search is a field in the library and on the page of projects, and inside the filters in a project. The size of tiles is a slider in a project and fixed in the library | LAY-9 · [Not decided yet](screens.md#not-decided-yet) |
| D63 | Medium | Choosing begins with "Select" in the library and the trash, and with nothing to see in a project on a desktop. The number of chosen photos has four places | SCREEN-4, SEL-7, BUILD-1 · [Where things live](screens.md#where-things-live) |
| D64 | Medium | The arrows to the next photo have four places | SCREEN-7, PHOTO-9 · [Views that fill the window](screens.md#views-that-fill-the-window) |
| D65 | Medium | The buttons zoom in steps of 1.5 in the library and 1.2 in a project. While comparing, the zoom is in the top row | INPUT-4, SCREEN-6 · [An open photo](interactions.md#an-open-photo) |
| D66 | Medium | "Import" is in the header of the library, in the left panel of a project, above the grid on a phone, and in the menu beside "New project" on the page of projects. Some of them open the dialog, others the files of the device | SCREEN-3 · [Where things live](screens.md#where-things-live) |
| D67 | Low | The same things in another order: "Info" and "Edit" as tabs, "Edit" and "Info" on a phone. The sections of the left panel and its rail. "Versions" among the tools. "Share gallery" and turning among the actions of the library | LAY-9, EDIT-7 · [Layout](patterns.md#layout) |
| D69 | Low | The shared gallery, the bar for ratings and the slider for the size of tiles change with a width of their own. The assistant loses its word below 1180 px on a page and below 1400 px in a project | LAY-1 · [Layout](patterns.md#layout) |
| D70 | Low | The page of projects scrolls as a whole and has no title on a phone. "Where else" and the page for shared photos set their own title and width | LAY-2, LAY-3 · [Layout](patterns.md#layout) |
| D72 | Medium | Not as specified: the bar for chosen photos has turning inside "More". | KEY-6, SEL-7 · [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) |
| D73 | Medium | A click on a photo chooses it in a project on a desktop, and opens it in the library and the trash. Escape and Delete also differ between them | SEL-1, INPUT-2 · [Not decided yet](interactions.md#not-decided-yet) |
| D74 | Medium | Holding a finger on a photo opens a menu in a project on a wide touch screen | INPUT-3 · [A photo in a grid](interactions.md#a-photo-in-a-grid) |
| D75 | Medium | On a phone, zooming and "Only the photo" only work with gestures, and so does the next photo in the library and in a project on its side | INPUT-1 · [Three ways in](interactions.md#three-ways-in) |
| D76 | Medium | With a slider reached by Tab, the keys for ratings do nothing, but Delete still takes the photo out of the project. Escape in the field of a value ends the tool that is on, and the value is saved | INPUT-7, EDIT-4, EDIT-6 · [Keys](interactions.md#keys) |
| D78 | Low | "Layers" has no "Reset". "Looks" has the picture "None" instead. The eye only shows a photo without a tool while it is held; only "Black & white" can stay switched off | EDIT-8 · [A slider](interactions.md#a-slider) |
| D79 | Medium | While a tool is on, the arrow keys go to the next photo and end it. A tool stays on when its section is closed, and Escape then ends something that is not in sight. The marks of repairs are 28 and 18 px | EDIT-9, INPUT-6, INPUT-9 · [Tools on the photo](interactions.md#tools-on-the-photo) |
| D80 | Medium | On a phone, the layers are in the last part, "Layers". The brush has no key for its soft edge | LAYER-1, LAYER-5 · [Layers and masks](interactions.md#layers-and-masks) |
| D81 | Low | The list of keys behind `?` and the user guide differ: some keys are only in the guide, and the keys for a new project, for lines and for handles are in neither | KEY-5 · [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) |
| D166 | High | In the desktop application, closing the window ends a running import without asking. A browser asks | DLG-4 · [Dialogs](patterns.md#dialogs) |
| D206 | Medium | The button of the assistant appears after the page and moves its neighbours: 136 px on a page, 140 px in a project, 52 px on a phone. The last state of the AI could be remembered on the device | LAY-17 · [What stays in place](patterns.md#what-stays-in-place) |
| D203 | Medium | "Copy edits", "Paste edits", "Pick" and "Reject" show only an icon | BTN-8 · [Icons](foundations.md#icons) |
| D210 | Low | The library shows photos without their edits, while a project shows them with their edits | PHOTO-9 · [Photos](patterns.md#photos) |
| D211 | Low | Without a connection, the looks and the albums say nothing about it | FB-16 · [Message](components.md#message) |
| D212 | Low | "Export", "Add to project" and "Share gallery" open a dialog and have no "…" | MENU-3 · [Menu](components.md#menu) |

### Why they are open

What the reviews of December 2026 left open on purpose:

- **D166:** Needs a question by the window of the desktop application itself, and a test on Windows and Linux.
- **D203:** At 320 px, the row above the tools has no room for more words. In the bar for ratings, the words would take the room of the stars on a phone.
- **D206:** The last state of the AI could be remembered on the device, so that the button is there at once. Not built yet.
- **D210:** The library has no project whose edits it could show, and a photo can have other edits in each project.
- **D211:** Found last. Only somebody who opens them for the first time without a connection notices it. `NoConnection.tsx` fits there as on the pages.
- **D212:** Not decided. MENU-3 asks for the "…", but these are main actions, which have little room on a phone.

Four more are not about the interface, and so have no number:

- **Gray counts as red** in the renderer when single colours are changed, as HSL has no hue for gray. It stays, because photos that are edited already would look different.
- **The first search for objects** in a photo takes about 22 seconds of the processor on a Raspberry Pi 5. After that, the answer is kept.
- **"Auto" turns two narrow alleys** of the test photos to 0.7 to 2.7° beside what looks straight.
- **After a crash of the browser,** a file that is imported again within ten minutes stands there twice: as the photo, and as a place "Not uploaded". The server cannot know earlier that nobody sends the first one any more. The place can be moved to the trash.

## Repaired

| No. | Weight | What it was | Rule | Guard |
| --- | --- | --- | --- | --- |
| D1 | High | A request to the assistant only appeared when the server had answered, and stayed in the field after an error | SAVE-1, SAVE-3 · [Sending and saving](patterns.md#sending-and-saving) | `agent.test.tsx` |
| D2 | High | Without a connection, dialogs, notices and the chat said "Failed to fetch" | SAVE-6 · [Sending and saving](patterns.md#sending-and-saving) | `send.test.ts`, `rules.test.ts` |
| D3 | High | Nobody learned that a client had sent a selection | FB-10 · [Feedback](patterns.md#feedback) | `AppNav.test.tsx` |
| D4 | High | With the assistant, the header of the library was wider than the window, and "Log out" was out of reach | LAY-13 · [Navigation](components.md#navigation) | Eye |
| D5 | High | Map, collages, galleries, trash and others did not show where they are, and had no way back | LAY-4, LAY-5 · [Layout](patterns.md#layout) | `AppNav.test.tsx` |
| D6 | High | The first start asked for the other app, and "Skip" was the only way to begin without one | BTN-1 · [Components](components.md#button) | `Switch.test.tsx` |
| D7 | Medium | Titles of pages in two sizes, and every page with its own width and edges | LAY-3 · [Layout](patterns.md#layout) | `rules.test.ts` |
| D8 | Medium | Moving to the trash lost the selection when it failed | SAVE-3 · [Sending and saving](patterns.md#sending-and-saving) | `Library.test.tsx` |
| D9 | Medium | Failures looked like success, and left after 6 seconds | FB-7 · [Notice](components.md#notice) | `NoticeBar.test.tsx` |
| D10 | Medium | In the film strip, the open photo was at the edge, so nobody saw what comes next | PHOTO-10 · [Photos](patterns.md#photos) | Eye |
| D11 | Medium | Beside the assistant, the name of the project was cut to one letter | LAY-11 · [Header](components.md#header) | Eye |
| D12 | Medium | Progress in green and grey, a blue cross and black arrows, as the browser draws them | FORM-11 · [What browsers draw](foundations.md#what-browsers-draw) | `rules.test.ts` |
| D13 | Medium | The settings only said where photos go for the AI while it was off | AI-7 · [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | Eye |
| D14 | Low | Round buttons of 36 and 44 px in the same header | BTN-7 · [Button](components.md#button) | Eye |
| D15 | Low | "Filters" with and without an icon, in three weights | BTN-10 · [Button](components.md#button) | Eye |
| D16 | Low | Buttons of dialogs were thinner than all others, the log in button was black, buttons of the edit panel had corners of 4 and 12 px | BTN-2, SHAPE-1 · [Button](components.md#button) | `rules.test.ts` |
| D17 | Low | Texts with 10 px | TEXT-1 · [Text](foundations.md#text) | `rules.test.ts` |
| D18 | Low | "Batch" and "3 images selected" | WORD-7 · [Wording](patterns.md#wording) | `rules.test.ts` |
| D19 | Low | `window.alert` when logging out fails | FB-11 · [Feedback](patterns.md#feedback) | `rules.test.ts` |
| D20 | Low | Focus ring in `--focus-ring`, too pale in the light theme | KEY-3 · [Colours](foundations.md#colours) | `rules.test.ts` |
| D21 | Low | After "Turn frame", the format was still called 5:4 | WORD-7 · [Wording](patterns.md#wording) | `cropUtils.test.ts` |
| D22 | Medium | How the photos of a project are sorted was hidden in the filters | LIST-5 · [Layout](patterns.md#layout) | `photoFinder.test.tsx` |
| D23 | Medium | Settings of a project were lost without "Save" | SAVE-7 · [Sending and saving](patterns.md#sending-and-saving) | `ProjectSettingsDialog.test.tsx` |
| D24 | Low | Collages had another title on a phone than on a desktop, and the page for switching had two | LAY-4 · [Layout](patterns.md#layout) | `rules.test.ts` |
| D25 | High | The settings were one page of 12 sections, 2,800 px long, and mixed what is for the user with what is for the whole server | DLG-9 · [Dialogs](patterns.md#dialogs) | `GeneralSettingsDialog.test.tsx` |
| D28 | Medium | Selected photos in the library: 12 actions of the same weight in a row, some without a verb ("Left") | SEL-7, BTN-4 · [Action bar](components.md#action-bar) | `Library.test.tsx` |
| D32 | Low | An import on a phone ended without a word: the number in the header only disappeared | FB-2 · [Progress](components.md#progress) | `ImportStatus.test.tsx` |
| D35 | Low | Cropping had no format for posts and stories: 4:5 and 9:16 only appeared after "5:4" and "Turn frame" | WORD-7 · [Wording](patterns.md#wording) | `cropUtils.test.ts` |
| D37 | Low | An address that does not exist led to the projects without a word | NAV-6 · [Feedback](patterns.md#feedback) | `NotFound.test.tsx` |
| D39 | Medium | White on `--success` had a contrast of 2.7, on badges and the button for picks | KEY-8 · [Colours](foundations.md#colours) | `designSystem.test.ts` |
| D44 | Low | On touch screens, the track of a slider ended in points | FORM-11 · [Fields](components.md#fields) | Eye |
| D45 | High | Without a connection, "Sending…" and "Saving…" stayed, and nobody heard that nothing was sent | SAVE-5 · [Sending and saving](patterns.md#sending-and-saving) | `queryClient.test.tsx` |
| D46 | High | With several photos selected, the edit panel named all of them although only the open one changed, and "Reset all" cleared all of them without a word | SEL-6, EDIT-20 · [Exposure in a project](designing.md#exposure-in-a-project) | `editSeveral.test.tsx` |
| D47 | High | The layers were a group between the others: whoever scrolled to a slider did not see whether it changed a layer or the whole photo, and a second click on a layer led to the whole photo without a word | EDIT-7 · [Panel](components.md#panel) | `LayersTool.test.tsx` |
| D48 | Medium | With one photo selected, "Print" took this one, "Slideshow" and "Share gallery" all of them, and none of them said so. On a phone, the menu was a small box at the top that scrolled | SEL-6, LAY-8 · [Menu](components.md#menu) | `OverflowMenu.test.tsx`, `TopBar.test.tsx` |
| D49 | Low | The rule for round buttons of 36 px in a header never worked, because a style outside of the layers overruled it | BTN-7 · [Button](components.md#button) | `designSystem.test.ts` |
| D50 | High | The edit panel had up to 20 tools below each other, on a phone 20 names in a row to swipe. Undo and "Reset all" scrolled away, and copying edits said nothing | EDIT-7, EDIT-8 · [Tabs](components.md#tabs) | `QuickFixPanel.test.tsx` |
| D51 | High | The grid of the library had no arrow keys, the dates beside it could not be opened with the keyboard, and `Ctrl`+`A` marked the text of the page while photos were loading | KEY-1, INPUT-7 · [Long grid](components.md#lists-and-data) | `VirtualizedAssetGrid.test.tsx` |
| D52 | High | A click on a photo in the trash selected it, so that nobody could look at it before deleting it for good. In the library, an open photo on a phone had only icons, with the trash beside the export | INPUT-2, PHOTO-9 · [Selection](components.md#selection) | `Trash.test.tsx` |
| D53 | Medium | The library could not be sorted, saved albums were hidden among the filters, and the period could be chosen twice while browsing by date | LIST-5 · [Lists and data](components.md#lists-and-data) | `Library.test.tsx` |
| D54 | High | The search for projects was hidden behind "Filters", and the only field in sight led to the assistant | LAY-9 · [Layout](patterns.md#layout) | `ProjectIndex.test.tsx` |
| D55 | Medium | The three dots of a project opened a dialog with three names, not a menu | MENU-11 · [Menus](components.md#menu) | `ProjectTile.test.tsx` |
| D56 | High | A mistake in one page left an empty window | SAVE-4, LAY-5 · [Feedback](patterns.md#feedback) | `PageBoundary.test.tsx` |
| D57 | High | A group of similar photos could not be finished without moving one to the trash, and hid the later ones | P5 · [Principles](README.md#principles) | `Similar.test.tsx` |
| D58 | Medium | A shared gallery had five buttons of the same weight, and no pictures. The list and the page of a gallery share one button and one menu now (`GalleryActions.tsx`) | P2, LIST-6 · [Lists and data](components.md#lists-and-data) | `Galleries.test.tsx` |
| D59 | Medium | A click anywhere in the field of a curve set a point there, and the photo jumped. Only a double click deleted it, and nothing said so | EDIT-5, KEY-1 · [Slider](components.md#slider) | `CurveEditor.test.tsx` |
| D82 | High | The 18 sections of the settings had no shared element: two classes for the title, six forms of a subtitle, five classes for the sentence, which stood above, below or inside the control, and five ways to separate them | LAY-15 · [Section](components.md#section) | `settingsForms.test.ts` |
| D83 | High | Turning something on in the settings was a switch, a pair of buttons or a checkbox that worked at once. The explanation stood in three places, and the row was 384 px wide in some sections, so the switch stood in the middle | FORM-8, FORM-12 · [Checkbox and switch](components.md#checkbox-and-switch) | `settingsForms.test.ts` |
| D84 | High | A choice with a second line was bare radio buttons in the settings ("Phone and other devices", "Search by meaning"), and option cards had no component and no example | FORM-9 · [Option cards](components.md#option-cards) | `formBlocks.test.tsx` |
| D85 | High | Lists of the settings: the title of a row not bold, a radius of their own, the action at the right end for devices and as three buttons below the row for accounts | LIST-6, LIST-1 · [Lists and data](components.md#lists-and-data) | `accounts.test.tsx` |
| D86 | Medium | "Recent activity" was a bare `details` in the settings, and the boxed one lived in a file of the color profiles | LAY-16 · [Panel](components.md#panel) | `settingsForms.test.ts` |
| D87 | High | "Download" in the settings, "Copy command" and the actions of forms there were filled, beside each other in one dialog. The buttons of the AI were put together from single classes. Forms in a section had the action on the left and "Cancel" on the right | BTN-11, BTN-1, BTN-2 · [Button](components.md#button) | `settingsForms.test.ts` |
| D88 | High | "Remove key" deleted the key of the search at once, although it cannot be shown again. "Change password", "Add account" and "Delete" opened a form without "…" | UNDO-2, MENU-3 · [Deleting and undoing](patterns.md#deleting-and-undoing) | `searchSettings.test.tsx` |
| D89 | High | The settings save themselves, and ended with "Close" | SAVE-7 · [Sending and saving](patterns.md#sending-and-saving) | `settingsForms.test.ts` |
| D90 | Medium | A state in the settings was a sentence ("Off. With it, …"), a dot built by hand, or muted text. Errors and warnings were text in a colour of its own, a new version was a warning, "New" a gray badge, and two explanations were only in a `title` | P6, FB-8, BTN-6 · [Section](components.md#section) | `settingsForms.test.ts` |
| D91 | Low | The jump marks of the settings were not described, and two sections there were called "Devices" | NAV-7, WORD-7 · [Navigation](components.md#navigation) | `settingsForms.test.ts` |
| D92 | Medium | Two rules for sizes: the same file was "5.25 MB" in one dialog and "5.3 MB" in the info, and "used", "total" and "free" in one line had 0, 1 and 2 decimals | WORD-11 · [Dates and numbers](patterns.md#dates-and-numbers) | `format.test.ts` |
| D93 | Medium | Dates in four styles and with the time in two, from ten places that each built their own: "05.12.2026, 10:22" in a dialog, "05. Dez. 2026, 10:22" in the info | WORD-11 · [Dates and numbers](patterns.md#dates-and-numbers) | `formats.test.ts` |
| D94 | Medium | Numbers without the sign for thousands, a decimal point in German, percent with and without a space and rounded up or down, "one or many" chosen by hand | WORD-6, WORD-9, WORD-11 · [Dates and numbers](patterns.md#dates-and-numbers) | `formats.test.ts` |
| D95 | Low | The time that is left in two wordings ("about a minute left" and "less than a minute left"), measures as "6000×4000" and "6000 × 4000" | WORD-11 · [Dates and numbers](patterns.md#dates-and-numbers) | `format.test.ts` |
| D96 | Low | The walk of `tools/ux-audit` looked for a tab, a button, a menu entry and a page that no longer exist, and waited too short for a slow machine: four steps failed, so the rules with "Audit" were not checked there | LAY-14 · [Checklist](README.md#checklist) | Eye |
| D97 | High | Main and second buttons were put together by hand in 14 files, each with its own height and size of text: the assistant, switching from another app, similar photos, cropping, looks, the settings of a project | BTN-2 · [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D98 | High | News above the page had a filled button beside the main action of the page: "That was me", "Yes, once a day", "Load it" | BTN-12, BTN-1 · [News above the page](components.md#news-above-the-page) | `buttonsAndDialogs.test.ts` |
| D99 | High | Deleting a gallery and freeing space on the phone were filled main buttons, "Move to trash" was filled, and versions, looks, music and people were deleted with a filled red button outside of a footer | BTN-3, BTN-13 · [Deleting and undoing](patterns.md#deleting-and-undoing) | `buttonsAndDialogs.test.ts`, `DeleteQuestion.test.tsx` |
| D100 | Medium | Emptying the filters and "Reset" in cropping were a box, an underlined text and a pill | BTN-2 · [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D101 | Low | The menu of a computer or storage was called "More for …", that of a colour profile "Actions for …", and "Remove…" had no icon | MENU-11, MENU-1 · [Menu](components.md#menu) | `buttonsAndDialogs.test.ts` |
| D102 | High | Dialogs that save themselves ended with "Close", and "Done" was filled in one dialog, outlined in the next and built by hand in a third | DLG-10, SAVE-7 · [Dialog](components.md#dialog) | `ModalShell.test.tsx`, `buttonsAndDialogs.test.ts` |
| D103 | Medium | The "×" of every dialog was built by hand, and so were the round buttons of the assistant, the comparison, the video and the arrows back | BTN-2, BTN-8 · [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D104 | Low | "Delete" stood left of "Keep" or "Keep it", "Cancel" and "Done" did the same in two dialogs, and "Only look" did what "×" does | DLG-6, BTN-13, BTN-12 · [Dialog](components.md#dialog) | `DeleteQuestion.test.tsx`, `buttonsAndDialogs.test.ts` |
| D105 | Medium | The round button was outside of the layer of the components, so `.wide-bar` did not work: the three dots of a header were 44 px high beside buttons of 36 px. News, notices and the state of the AI had a "×" of their own | BTN-2, BTN-7 · [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D107 | Medium | Choices with 2 to 4 short names were selection lists that hide half of them: the format and the caption of a print, the direction of a date, a series or a collage, the extra paper, the time of a slideshow. The shape of a panorama and the age of photos had long names in such a list | FORM-5, FORM-9 · [Segments](components.md#segments) | `choices.test.ts`, `SegmentedChoice.test.tsx` |
| D108 | Medium | Option cards were built three times: in the social media image, for a new film profile, and when a project is deleted, where nothing showed which one was chosen | FORM-9, BUILD-1 · [Option cards](components.md#option-cards) | `choices.test.ts` |
| D109 | Low | Whether a photo is shown whole or fills its place was segments in two orders, and a checkbox with two texts | FORM-5, WORD-7 · [Segments](components.md#segments) | `choices.test.ts` |
| D110 | Medium | Selection lists had a look of their own in the filters of a project, in the dialog for the date and in the slideshow | FORM-4, FORM-11 · [Fields](components.md#fields) | `choices.test.ts` |
| D111 | Medium | The tags of a project were chips built by hand, and a real chip started something: it chose a town, and applied a version | FORM-7, BUILD-1 · [Chip](components.md#chip) | `choices.test.ts` |
| D112 | Medium | "Copy to this phone first" was a switch, but only counted with "Import". The rows of switches for computers that help, the storage at home and collages were built in four ways | FORM-8, FORM-13 · [Checkbox and switch](components.md#checkbox-and-switch) | `choices.test.ts` |
| D113 | Medium | Sliders had three looks. Their value stood in the label, on the right, or nowhere, and could not be typed: print, social media image, collages, cropping | FORM-14, EDIT-1 · [Slider](components.md#slider) | `choices.test.ts` |
| D114 | Medium | Fields and their labels were built by hand: the login had two looks in one form, the name of a project three, and the field that confirms deleting a project had a label that was not connected to it | FORM-15, FORM-1 · [Fields](components.md#fields) | `structure.test.ts` |
| D115 | Medium | What is wrong with a form was red text in several sizes and boxes built by hand, also in the login, when connecting to a server, when switching from another app and when deleting a project, where screen readers did not hear it | FORM-2, FB-8 · [Fields](components.md#fields) | `structure.test.ts` |
| D116 | Medium | What opens and closes had an arrow on the left, on the right, or none: the reasons for a rating, the steps and sources of the assistant, the login, the catalog of another app, a new project | LAY-16 · [Panel](components.md#panel) | `structure.test.ts` |
| D117 | Medium | Lists outside of the settings had four kinds of boxes, four classes for the second line and five forms of being empty: color profiles, the import queue, work, damaged photos, music, projects to choose | LIST-6 · [Lists and data](components.md#lists-and-data) | `structure.test.ts` |
| D118 | Medium | The title of a section outside of the settings had seven forms, and "Connect a computer" and "New film profile" were filled buttons in a section | LAY-15, BTN-11 · [Section](components.md#section) | `structure.test.ts` |
| D119 | Low | Links to the guide were written in four files, with addresses in three places and three ways to hide where Arciva runs | FORM-16 · [Link to the guide](components.md#link-to-the-guide) | `structure.test.ts` |
| D120 | Low | The radius of a card had two names, `rounded-2xl` and `rounded-card`. 10 places are left, in files that others change | SHAPE-1 · [Shapes](foundations.md#shapes) | `structure.test.ts` |
| D121 | Low | Badges were built by hand: the dark one on a photo in seven places with four sizes and two shapes, the one of the AI beside `.badge--ai`, which nobody used, and `CountBadge` twice | FB-15, BUILD-1 · [Badge](components.md#badge) | `states.test.ts` |
| D122 | Medium | Bars for progress in four looks, two of them silent for screen readers. While a backup was unpacked, the bar looked empty | FB-3 · [Progress](components.md#progress) | `states.test.ts` |
| D123 | Medium | "Loading…" was at the top, in the middle or on the left, muted or not, and some of it did not say what is loading | FB-14, LAY-10 · [Progress](components.md#progress) | `states.test.ts` |
| D124 | Low | The page for shared photos was one sentence when it was empty, without a title and a way on | FB-12 · [Empty page](components.md#empty-page) | `states.test.ts`, `Share.test.tsx` |
| D125 | Medium | The mark of a selected photo was built again in "Where else", in a shared gallery and in "Similar photos", there as a red bin in another corner. In the last two, a selected photo had no border | SEL-4 · [Selection](components.md#selection) | `states.test.ts` |
| D126 | Low | Selected photos were "marked" on one page and "chosen" on the next | SEL-8, WORD-7 · [Choosing](patterns.md#choosing) | `states.test.ts` |
| D127 | Medium | "Where else" and "Similar photos" had bars of their own for selected photos, at the bottom of a desktop as well, and on a phone on its side the bar and the navigation were there together | SEL-7, SCREEN-4 · [Selection](components.md#selection) | `states.test.ts`, `SelectedPhotos.test.tsx` |
| D128 | Medium | Switching between grid and list was built twice with two looks, in the library and in the header of a project. The switches in menus were drawn by hand (was D41) | BUILD-1, FORM-6 · [Segments](components.md#segments) | `together.test.tsx` |
| D129 | Medium | "Try again" was a plain button, an underlined word, a filled button and a button of its own, depending on the page | BTN-2, FB-7 · [Button](components.md#button) | `together.test.tsx` |
| D130 | Medium | "Filters" and "Keyboard shortcuts" did not take the focus, and did not give it back | DLG-7 · [Dialog](components.md#dialog) | `together.test.tsx` |
| D131 | Medium | The export had its own option cards, fields, bar, buttons, sliders and lists with two to four choices, and deleted a preset without asking | FORM-5, FORM-9, FORM-14, FB-3, UNDO-2 · [Option cards](components.md#option-cards) | `together.test.tsx`, `ExportDialog.test.tsx`, `choices.test.ts` |
| D132 | Low | The new page for visitors of a gallery had filled buttons as a filter, labels and errors of its own, "chosen" instead of "selected", dates of its own and a loading text at the top | FORM-6, FORM-15, FB-14, SEL-8, WORD-11 · [Field](components.md#fields) | `structure.test.ts`, `states.test.ts`, `formats.test.ts` |
| D133 | Medium | The ways to import looked like cards to choose from, in two sizes of text, with a pale line and a gap beside the third | BUILD-1 · [Action list](components.md#action-list) | `ImportDialog.test.tsx`, `rules.test.ts` |
| D134 | Medium | While a folder was read, the number was larger than what it was about, the bar stood in between, and with reduced motion it looked half done | FB-3 · [Progress](components.md#progress) | `ReadingFiles.test.tsx` |
| D136 | Low | Zoom counted from the size of the window, so nobody could see a photo at 100 % on purpose | INPUT-4 · [Controls on photos](components.md#controls-on-photos) | `ZoomControls.test.tsx` |
| D140 | High | The settings of the search by meaning named the text service twice, as who chooses the photos and with its key, and did not say what works without it. The owner concluded that no search works without a key | AI-8 · [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | `searchSettings.test.tsx` |
| D165 | High | The card of a running import opened by itself over tabs and buttons, and its "×" did not say whether it hides the card or stops the import. It spoke of a "page" in the desktop application as well | FB-5, FB-13 · [Progress](components.md#progress) | `ImportStatus.test.tsx` |
| D167 | High | In the desktop application, the browser asked whether an address with numbers may view the files, without a word before or after it | FB-11 · [Progress](components.md#progress) | `ImportDialog.test.tsx`, `test_window_folders.py` |
| D168 | Low | The number of photos stood without the sign for thousands beside an album in the rules of the phone and beside a date in the project | WORD-11 · [Dates and numbers](patterns.md#dates-and-numbers) | `formats.test.ts` |
| D169 | Medium | The tools for editing had two choices, a group of sizes, the channels of the curves and the colors as buttons of their own, checkboxes and a switch without its row, "Reset" and "Delete all" as text, and the arrow of a section on the right in the info and on the left in the tools. The sizes of the grain had no translation | FORM-5, FORM-6, FORM-8, BTN-2, LAY-16, WORD-2 · [Segments](components.md#segments) | `choices.test.ts`, `editPanel.test.ts` |
| D170 | Medium | In a project, the header had buttons, a field and counters of its own, the filters were checkboxes in pills with "Reset", the project panel had fields without the look of a field and a filled button in a section, and the date of a project had its own form | BTN-2, BTN-11, FORM-7, FORM-15, WORD-11 · [Chip](components.md#chip) | `editPanel.test.ts`, `rules.test.ts`, `formats.test.ts` |
| D171 | Medium | In the library, the search, the filters, the buttons for choosing and "Load more projects" were built by hand, links were underlined buttons, the badges on photos had two blacks, and the loading text was not announced | BTN-2, FORM-4, FORM-7, FB-14, FB-15 · [Button](components.md#button) | `editPanel.test.ts`, `rules.test.ts`, `states.test.ts` |
| D172 | Medium | In the library, the photo covered the border of a selected tile. On a phone only the tick was left | SEL-4 · [Selection](components.md#selection) | `states.test.ts` |
| D173 | Medium | In the filmstrip, a selected photo looked like the one that is shown, without a tick. In the grid of a project on a phone it had the tick but no border | SEL-4 · [Selection](components.md#selection) | `states.test.ts` |
| D174 | Medium | When a page, a list or a part of a panel could not be loaded, it said so in seven forms: a red message, plain text in the middle or at the side, an empty page, the error of a field. Half of them had no "Try again" | FB-16 · [Message](components.md#message) | `loadFailed.test.tsx` |
| D175 | Medium | On every open photo of a project, the round button that shows the original lay over the one for before and after, because it was a `.btn` without its width | BTN-2 · [Button](components.md#button) | `CompareButton.test.tsx` |
| D176 | Medium | In the library, Escape in "Only the photo" closed the photo instead of showing the controls again | INPUT-6 · [An open photo](interactions.md#an-open-photo) | `PhotoViewer.test.tsx` |
| D177 | Medium | While comparing, the stars were missing in narrow columns, so the photos could not be rated there | INPUT-1 · [Three ways in](interactions.md#three-ways-in) | `CompareDialog.test.tsx` |
| D178 | Low | On a Mac, German texts named the key "Strg", the titles of "Undo" and "Redo" named Ctrl, and the key above Enter did not choose a similar photo | KEY-5 · [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `keyboard.test.ts`, `Similar.test.tsx` |
| D179 | Low | One English word of the interface and the server had two German ones, and that of the interface won: the assistant wrote "Sortierung" where it moves photos into projects | WORD-7 · [Wording](patterns.md#wording) | `i18n.test.tsx` |
| D180 | High | Scrolling through a large project showed empty tiles: images of tiles that had left the grid went on loading, and those on the screen waited behind hundreds of them. Nothing showed that a photo was coming | FB-4 · [Photos](patterns.md#photos), [Progress](components.md#progress) | `GridPicture.test.tsx`, `gridScrolling.test.ts`, `useThumbRender.test.tsx` |
| D181 | High | "Comparing your photos…" stayed for minutes without a number, started again with every visit, and nobody saw whether anything happened | FB-2 · [Progress](components.md#progress) | `Similar.test.tsx` |
| D182 | Medium | The library had 8 pages, among them the drafts of projects and the profiles of cameras, which are not photos | LAY-4 · [Navigation](components.md#navigation) | `AppNav.test.tsx` |
| D183 | Medium | A collage was only found again in the library, not in the project whose photos it shows, and its editor led back to the library | LAY-5 · [Layout](patterns.md#layout) | `Creations.test.tsx`, `CreationEditor.test.tsx` |
| D184 | Low | "Collage" meant two things: a draft to arrange, and one image of several photos for social media | WORD-7 · [Wording](patterns.md#wording) | `SocialMediaExportModal.test.tsx` |
| D185 | Low | Where one RAW photo of a color chart was needed, the library showed all photos and offered "Select all" | P8 · [Photos](patterns.md#photos) | `PhotoPicker.test.tsx` |
| D186 | Low | On a phone on its side, the choices for the rating in the filters of a project are 36 px wide | SPACE-2 · [Distances](foundations.md#distances) | Eye |
| D187 | Low | The info of a photo in the library has "×" and "Close", which do the same | DLG-5, LAY-19 · [Dialog](components.md#dialog) | `LibraryExport.test.tsx` |
| D188 | Low | In the library, the bar above the photos appears with the first filter and moves them by 66 px. The row of the count grows by 8 px when "Select" comes | LAY-17 · [What stays in place](patterns.md#what-stays-in-place) | `Library.test.tsx` |
| D189 | Low | "Open in new tab" is the only entry in the menu of a project without an icon | MENU-1 · [Menu](components.md#menu) | `ProjectIndex.test.tsx`, `AppMenu.test.tsx` |
| D190 | Low | The ring of the focus is cut off at the top of the search of the library | KEY-3 · [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | Eye |
| D191 | High | With two photos chosen in a project, "Compare" came into the header, moved its buttons by 131 px and cut the name of the project to one letter | LAY-17, LAY-11 · [What stays in place](patterns.md#what-stays-in-place) | `TopBar.test.tsx` |
| D192 | Medium | Up to 400 px, "Import" of a project on a phone was only an icon | BTN-8 · [Icons](foundations.md#icons) | Eye |
| D193 | Medium | 16 buttons with only an icon had no `title`, so nobody learned with the mouse what they do | BTN-8 · [Icons](foundations.md#icons) | `iconButtons.test.ts` |
| D194 | Medium | While somebody typed in the search of the library, two rows came one after the other and moved the photos by 66 and 48 px | LAY-17 · [What stays in place](patterns.md#what-stays-in-place) | `SmartAlbums.test.tsx` |
| D195 | Low | Without a result, the library had a message and a button of its own, and it said "0 photos" while it was still loading | FB-12 · [Empty page](components.md#empty-page) | Eye |
| D196 | Medium | Whoever chose another photo in a project saw the info jump by up to 188 px if it had camera data, and every 4 seconds while the photo was processed | FB-4, LAY-17 · [What stays in place](patterns.md#what-stays-in-place) | `photoFacts.test.ts`, `useHeldHeight.test.tsx` |
| D197 | Medium | With text at 200 % on a desktop, the header of a project ran over the edge, because the styles counted in `rem` and the layout in px | LAY-14, LAY-1 · [Layout](patterns.md#layout) | `useCompactLayout.test.ts` |
| D198 | Medium | While the code of a page was loading, the window was blank | FB-14 · [Progress](components.md#progress) | `PageLoading.test.tsx` |
| D199 | Low | The empty archive stood directly below its title | LAY-10 · [Layout](patterns.md#layout) | Eye |
| D200 | Low | For a finger, the background colors of a social media image were 36 px | SPACE-2 · [Distances](foundations.md#distances) | Audit |
| D201 | Low | In "Add from the library" on a phone, "In project" lay over "RAW" | PHOTO-6 · [Cards and tiles](components.md#cards-and-tiles) | `gridSelection.test.tsx` |
| D202 | High | With text at 200 % on an upright phone, the row with the parts of the edit panel was 45 px wide at 390 px and 16 px at 360 px, so another part could not be opened with a finger | LAY-14, SPACE-2 · [Distances](foundations.md#distances) | `QuickFixPanel.test.tsx`, Eye |
| D204 | High | With text at 200 %, the last buttons of the header on a phone lay outside of the screen: "More actions" in a project at 360 px, and two of three in the library and on the page of projects | LAY-14, LAY-12 · [Header](components.md#header) | Eye |
| D205 | Medium | News above the page comes some seconds after the page and pushes all of it down by 63 px, and up again when it is answered. With text at 200 % on a phone, one message fills the screen | LAY-17, LAY-14 · [What stays in place](patterns.md#what-stays-in-place) | `OwnerQuestions.test.tsx` |
| D207 | Low | Devices, "Switch to Arciva" and "This phone" mark no place in the navigation | LAY-4 · [Layout](patterns.md#layout) | `AppNav.test.tsx` |
| D208 | Low | What opens a dialog has no "…" at its end: "Change capture date", "Change place", "Title and keywords", "Film data", "Merge to HDR", "Print", "Social media image", "Connect a computer", and "New collage, book or film" on its empty page | MENU-3 · [Menu](components.md#menu) | `buttonsAndDialogs.test.ts` |
| D209 | Low | The order of the photos is only an icon on a phone, in the library and in a project | BTN-8 · [Icons](foundations.md#icons) | `photoFinder.test.tsx` |
| D213 | High | Without a connection, pages were empty or said that there is nothing, as if the photos were gone | FB-12 · [Empty page](components.md#empty-page) | `noConnection.test.tsx`, `states.test.ts` |
| D214 | High | Opening Arciva without a connection showed the login page, as if the user were logged out, and it stayed when the connection was back | SAVE-6 · [Sending and saving](patterns.md#sending-and-saving) | `startWaits.test.tsx` |
| D215 | High | Photos of an import that was left said "Processing" for ever, and importing them again added them a second time | SAVE-4 · [Sending and saving](patterns.md#sending-and-saving) | `test_unfinished_uploads.py` |
| D216 | Low | Such photos counted as photos on the card of the project, above its grid and at its dates | WORD-11 · [Dates and numbers](patterns.md#dates-and-numbers) | `countedPhotos.test.tsx` |
| D217 | Low | A project that was left was empty when somebody came back to it without a connection | FB-16 · [Message](components.md#message) | `leftProject.test.tsx` |
| D218 | Low | With text at 200 % on a phone, the badge "Suggested" of similar photos was cut off and lay under the circle for selecting | LAY-14, PHOTO-6 · [Cards and tiles](components.md#cards-and-tiles) | Eye |
| D219 | High | A click on a segment, such as a colour filter, pushed the whole workspace up by 69 to 110 px on low screens, and it stayed so: the hidden radio button was not held by its label | FORM-19 · [Segments](components.md#segments) | `choices.test.ts` |
| D220 | Medium | On a phone a whole-photo template left the list open with its sliders out of sight | LAYER-3, LAYER-6 · [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx` |
| D221 | Medium | The picture of a saved stack showed only its last layer at full strength. Returning to a previous look while a preview was running could leave its tile blank | EDIT-17 · [Editing](interactions.md#editing) | `effects.test.ts`, `useThumbRender.test.tsx` |
| D267 | Low | Forgot password, failed backups and phone photo names had a framed disclosure inside a card. The storage form added an edge around its own groups | LIST-3, LAY-16 · [One frame per group](controls.md#one-frame-per-group) | `formBlocks.test.tsx`, `structure.test.ts`, `accounts.test.tsx`, `ThisPhone.test.tsx`, `phoneLibrary.test.tsx`, `GalleryHostSettings.test.tsx` |
| D268 | Medium | A right-click or menu key in an overflow menu could open another menu on the tile or page beneath it | MENU-5, MENU-9 · [A flat menu](controls.md#a-flat-menu) | `AppMenu.test.tsx` |
| D269 | Medium | Unavailable commands still appeared in menus. When the focused entry disappeared the keyboard could lose its place | MENU-2, MENU-10, KEY-2 · [A flat menu](controls.md#a-flat-menu) | `OverflowMenu.test.tsx`, `ContextMenu.test.tsx` |
| D270 | Low | Rows, devices, layers and tiles gave their menu buttons different edges. Menu items had their own colours and no focus outline. Removing could appear above settings | MENU-1, MENU-12, BTN-2, KEY-3 · [One action per target](controls.md#one-action-per-target) | `menus.test.tsx`, `TopBar.test.tsx`, Eye |
| D271 | Medium | The assistant width button could look idle while pressed. Editing tools drew the chosen state themselves. The assistant used a smaller button on a wide touch screen | BTN-2, BTN-7, BTN-9 · [Button](components.md#button) | `together.test.tsx`, `agent.test.tsx` |
| D272 | Medium | After another app changed a photo, both answers were filled and the assistant remained available beside a question about permanent loss | BTN-1, BTN-3, DLG-12 · [Dialog](components.md#dialog) | `phoneLibrary.test.tsx` |
| D273 | Low | The gallery put a second frame around cards, repeated Export in a menu and used a select for three short fixed values | LIST-3, LAY-19, FORM-5, FORM-20 · [Choosing a control](controls.md) | `controlExample.test.tsx`, Eye |
| D274 | Medium | On load or resize the tab strip moved the gallery down to Choices. Examples overflowed the page on a narrow phone and at large text sizes | FORM-6, LAY-14 · [Tabs](components.md#tabs) | `Tabs.test.tsx`, Eye |
| D68 | Medium | One thing had several names: "Clear all filters", "Previous image", "Change date", "Move back to the projects", "Stack RAW pairs" beside "Clear all", "Previous photo", "Change capture date", "Unarchive", "Stack RAW and JPEG pairs" | WORD-7 · [Wording](patterns.md#wording) | `words.test.ts` |
| D71 | Low | A collage had a button for deleting below its tile, while every other tile and row has a menu | LIST-2, MENU-1 · [Menu](components.md#menu) | `Creations.test.tsx` |
| D263 | High | With Edit all, changing only a painted or detected mask could replace gradients on other photos | EDIT-20, SEL-9 · [Layers and masks](interactions.md#layers-and-masks) | `layerState.test.ts` |

## Which pull request repaired what

For D186 to D219, which were repaired at the same time in many pull requests.

| Pull request | Findings |
| --- | --- |
| [#550](https://github.com/JoMe92/arciva/pull/550) | D202 |
| [#552](https://github.com/JoMe92/arciva/pull/552) | D219 |
| [#558](https://github.com/JoMe92/arciva/pull/558) | D193 |
| [#559](https://github.com/JoMe92/arciva/pull/559) | D191, D192 |
| [#561](https://github.com/JoMe92/arciva/pull/561) | D194 |
| [#563](https://github.com/JoMe92/arciva/pull/563) | D200, D201 |
| [#564](https://github.com/JoMe92/arciva/pull/564) | D195, D198, D199 |
| [#566](https://github.com/JoMe92/arciva/pull/566) | D196 |
| [#568](https://github.com/JoMe92/arciva/pull/568) | D197 |
| [#572](https://github.com/JoMe92/arciva/pull/572) | D208 |
| [#573](https://github.com/JoMe92/arciva/pull/573) | D189 |
| [#574](https://github.com/JoMe92/arciva/pull/574) | D205 |
| [#575](https://github.com/JoMe92/arciva/pull/575) | D187 |
| [#576](https://github.com/JoMe92/arciva/pull/576) | D186 |
| [#577](https://github.com/JoMe92/arciva/pull/577) | D209 |
| [#578](https://github.com/JoMe92/arciva/pull/578) | D207 |
| [#580](https://github.com/JoMe92/arciva/pull/580) | D188, D190 |
| [#586](https://github.com/JoMe92/arciva/pull/586) | D204 |
| [#619](https://github.com/JoMe92/arciva/pull/619) | D213 |
| [#620](https://github.com/JoMe92/arciva/pull/620) | D213 |
| [#621](https://github.com/JoMe92/arciva/pull/621) | D215 |
| [#622](https://github.com/JoMe92/arciva/pull/622) | D216 |
| [#623](https://github.com/JoMe92/arciva/pull/623) | D214 |
| [#624](https://github.com/JoMe92/arciva/pull/624) | D217 |
| [#625](https://github.com/JoMe92/arciva/pull/625) | D216 |
| [#626](https://github.com/JoMe92/arciva/pull/626) | D218 |

## Limits

`rules.test.ts` counts what older code still does and new code must not. A number may only become smaller: whoever repairs some of them lowers it in the test, in the same pull request. What has the number 0 is done, and stays that way.

`formats.test.ts` does the same for dates and numbers that are written outside of `shared/format.ts`.

`states.test.ts` names the files that still have a badge, a bar or a loading text of their own, with their number.
