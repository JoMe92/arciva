# Findings

What did not fit in the interface, which rule it breaks, and what keeps it from coming back. [How to enter something](README.md#when-you-find-something)

- **Weight:** *high* – somebody cannot go on, loses something, or is misled. *Medium* – costs time or trust. *Low* – looks untidy.
- **Guard:** the test that fails when it comes back. "Eye" means that only a person can see it.
- A finding moves to [Repaired](#repaired) and keeps its number. No number is used again.
- **Rule:** the number of the [rule](rules.md) that is broken, and the place where it is explained.
- D60 to D81 came from a comparison of all screens in the code in December 2026. That review did not include a visual check.
- D186 to D201 and D205 to D209 come from a look at all screens outside of the edit panel on 27 December 2026, on six sizes, with the running application. Shared galleries, the page for visitors, the assistant and people were left out. D202 to D204 and D210 to D218 come from the reviews after it.
- D280 to D285 come from the visitor review on 30 December 2026 at `9b7ddb3e5`. It used a test gallery on the development server and compared the first view at five sizes.

## Open

### Desktop and Android walkthrough

See the [case log, impact, acceptance criteria and guards](review-device-2026-12-30.md#finding-and-repair). Implemented on `fix/device-review-20261230` after PR #677. The [independent recheck](review-device-2026-12-30.md#independent-recheck) distinguishes agent evidence from outstanding human and device checks.

| No. | Weight | What | Rule |
| --- | --- | --- | --- |
| D364 | High | T12, W. Escape silently threw away a multi-sentence visitor note in both creation and editing. | DLG-7, SAVE-3 |
| D365 | Medium | E01, D and A. A syntactically valid but refused email address showed a generic 422 with no field to correct. | FORM-15, KEY-1 |
| D366 | High | T05, W. Owner saw a persistent 0 of 1 failure despite a ready photo and working visitor download. | FB-4, FB-7 |
| D367 | Medium | T01, T05, T06, W. Closing the creation receipt left focus on the document. Tab jumped to a device notice. | KEY-1, DLG-6 |
| D368 | Low | E03, A. Empty results read “0 von 3 Projekte”. | WORD-2 |
| D369 | Medium | E27, A. Showing Compare on mark two moved the first row 28 px and Done 30 px under the finger. | LAY-17, SEL-9 |
| D370 | High | T11, W2. After a delayed 503 the only error was at y 1153.5 below the visible edge at 798. A person could resubmit blindly. | FB-7, SAVE-3 |
| D371 | High | N03. Android denied access. Instructions named Arciva even though the app was Arciva Local. A person could grant access to the wrong edition. | WORD-2, TRUST-2 |
| D372 | Medium | X2, N. The German edits reminder and save card printed an English Android error about unreadable originals. The user had no recovery instruction. | WORD-2, FB-7 |
| D373 | High | X1, E29 and E32. Removing the active mark left one checked file but opened another in Edit or social export. Draft creation shared that target. | SEL-9, SCREEN-11 |
| D374 | Medium | E32 A2. A hidden assistant placeholder left only 70 px for a six-line German title with split words. | LAY-14, SCREEN-11 |
| D375 | Medium | V1 and V2. Clearing either empty visitor filter or closing the sent confirmation dropped keyboard focus on the body. | KEY-1, KEY-13 |
| D376 | Medium | E32 AL. Browser bars left 743 × 280. Background started below the visible sheet. Primary action began at y 438. | SCREEN-11, LAY-14 |
| D377 | Low | E13 A. Both map zoom controls had English tooltips and accessible names on an otherwise German page. | WORD-2, KEY-12 |

### Sharing a gallery

**Partial review** of the German sharing form on 30 December 2026 at `a6df1c6be`, in Chromium at 1440 × 900 in the light theme. The isolated test captured the options sent by the form to a simulated service. Saved permissions and visitor access remain unverified.

The six original findings below have implementations on `fix/device-review-20261230`. Keep the [acceptance criteria](review-sharing.md#required-cases) and [independent walkthrough](review-device-sharing.md) with them until the combined review is signed off.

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

## Repaired

### Full application review on 30 December 2026

[Scope, evidence and limits](review-2026-12-30.md). Each rule links to the reproduction.

| No. | Weight | What changed | Rule | Guard |
| --- | --- | --- | --- | --- |
| D320 | High | Choosing a project to move a chat to now waits for the destinations and retries a failed list. | [FB-14, FB-16, FB-18](audit-entry.md#findings) | `agent.test.tsx` |
| D321 | Medium | When the last active chat is archived the list points to the archive. | [FB-19](audit-entry.md#findings) | `agent.test.tsx` |
| D322 | High | Chat history and individual conversations distinguish waiting, failure and retry from a new chat. | [FB-14, FB-16](audit-entry.md#findings) | `agent.test.tsx` |
| D323 | Medium | Each example attached to a message has a full removal target. | [SPACE-2, BTN-8](audit-entry.md#findings) | `agent.test.tsx` |
| D324 | Medium | When copying a helper link, storage command or sign-in code fails, the text can be selected manually. | [FB-8, SAVE-4](audit-entry.md#findings) | `Devices.test.tsx`, `ai.test.tsx` |
| D325 | Medium | A rejected password receives focus and its own error in both device dialogs. | [FORM-2, FORM-15](audit-entry.md#findings) | `Devices.test.tsx` |
| D326 | Medium | Instructions for connecting a helper include the Server section of Settings. | [DLG-9, P8](audit-entry.md#findings) | `Devices.test.tsx`, Eye |
| D330 | High | Removing a comparison pane keeps focus on its neighbour or closes the comparison when one photo remains. | [KEY-1, KEY-2, DLG-7](audit-editing.md#findings) | `CompareDialog.test.tsx` |
| D331 | High | Saving a version waits for the name check and asks before replacing an existing version. | [P4, FB-16, SAVE-3](audit-editing.md#findings) | `VersionsTool.test.tsx` |
| D332 | Medium | A late save leaves the next version name and current focus alone. | [SAVE-10, KEY-1](audit-editing.md#findings) | `VersionsTool.test.tsx` |
| D333 | Medium | Keeping a version returns focus to its Delete action. | [KEY-1, KEY-3](audit-editing.md#findings) | `VersionsTool.test.tsx` |
| D334 | High | Zoomed photos have direction buttons and scoped arrow keys. The compact comparison keeps removal actions clear. | [INPUT-1, INPUT-4, KEY-1](audit-editing.md#findings) | `ZoomablePhoto.test.tsx`, `CompareDialog.test.tsx`, Eye |
| D335 | High | The lookup table requires a successful save of the current film profile. | [P7, SAVE-3, BUILD-8](audit-editing.md#findings) | `ColorProfiles.test.tsx` |
| D336 | Medium | The same chart pair can be calculated again after a failure. | [FB-7, FB-16](audit-editing.md#findings) | `ColorProfiles.test.tsx` |
| D337 | High | Removing both measurements of an exposure requires an explicit decision. | [UNDO-2, BTN-13](audit-editing.md#findings) | `ColorProfiles.test.tsx` |
| D340 | High | A failed read of incoming shares offers a retry with the files still waiting. | [FB-16](audit-output.md#findings-and-reproduction) | `Share.test.tsx` |
| D341 | High | An earlier share request cannot replace a newer batch. Lost-file reports survive. | [SEL-9, BUILD-8](audit-output.md#findings-and-reproduction) | `Share.test.tsx` |
| D342 | Medium | Cancelling an incoming share blocks competing submissions and restores the destination on failure. | [P7, SAVE-3, SAVE-4](audit-output.md#findings-and-reproduction) | `Share.test.tsx` |
| D343 | High | Gallery permissions stay fixed until the host answers. | [TRUST-2, SAVE-10](audit-output.md#findings-and-reproduction) | `Galleries.test.tsx` |
| D344 | Medium | Draft creation keeps title and format together throughout the request. | [SAVE-10, P7](audit-output.md#findings-and-reproduction) | `Creations.test.tsx` |
| D345 | High | A visitor’s name stays consistent with the first mark submitted under it. | [KEY-12, SAVE-10](audit-output.md#findings-and-reproduction) | `VisitorPage.test.tsx` |
| D346 | High | Host settings cannot appear cancelled after a change has been sent. | [FB-13, SAVE-8](audit-output.md#findings-and-reproduction) | `GalleryHostSettings.test.tsx` |
| D350 | High | Changing the comparison scope drops hidden matches from the answer and count. | [SEL-9](review-2026-12-30.md#library-and-navigation) | `things.test.tsx` |
| D351 | Medium | People and match corrections keep the submitted selection stable and retryable. | [SEL-9, SAVE-10](review-2026-12-30.md#library-and-navigation) | `things.test.tsx` |
| D352 | High | People and Trash retain earlier results and retry only the failed page. | [FB-16, FB-21](review-2026-12-30.md#library-and-navigation) | `things.test.tsx`, `Trash.test.tsx` |
| D353 | High | Library, Similar and Trash report partial changes without offering to reverse the entire batch. | [P7, SEL-9, UNDO-1](review-2026-12-30.md#library-and-navigation) | `Library.test.tsx`, `Similar.test.tsx`, `Trash.test.tsx` |
| D354 | Medium | All four draft editors expose a parent heading for their tools. | [KEY-7](review-2026-12-30.md#library-and-navigation) | `CreationEditor.test.tsx` |
| D355 | Low | Both workspace splitters belong to the main landmark. | [KEY-7](review-2026-12-30.md#library-and-navigation) | `toolKeys.test.tsx` |
| D356 | Medium | The name of a photo action includes its visible date and the filename. | [KEY-10](review-2026-12-30.md#library-and-navigation) | `things.test.tsx` |
| D357 | High | Project history waits for confirmation and discards only the affected step after a partial change. | [SEL-9, UNDO-1](review-2026-12-30.md#library-and-navigation) | `compactSelectionKeys.test.tsx`, `useHistory.test.tsx` |
| D358 | High | Sorting out a pair never offers to restore both files on a partial reply. | [SEL-9, UNDO-1](review-2026-12-30.md#library-and-navigation) | `SortOut.test.tsx` |
| D359 | Medium | The accessible names of New, Assistant and Auto include the displayed words in German and English. | [KEY-10](review-2026-12-30.md#library-and-navigation) | `texts.test.ts`, `TopBar.test.tsx` |
| D360 | Medium | Project tiles and photo controls expose counts, client information and ratings as descriptions. | [KEY-14, KEY-10](review-2026-12-30.md#library-and-navigation) | `ProjectTile.test.tsx`, `clientFeedback.test.tsx` |
| D361 | Medium | A delayed chart read no longer implies the source photo is gone. The user can retry in the affected slot. | [FB-16, KEY-10](review-2026-12-30.md#library-and-navigation) | `ColorProfiles.test.tsx` |
| D362 | Medium | Phone notification, lock, permission and download texts have native German resources. | [WORD-2](review-2026-12-30.md#library-and-navigation) | `test_translations.py`, Eye |
| D363 | Medium | The locked screen allows scrolling to Unlock in short windows and at large text sizes. | [LAY-14, LAY-10](review-2026-12-30.md#library-and-navigation) | Eye |

### Platform and trust review on 30 December 2026

| No. | Weight | What changed | Rule | Guard |
| --- | --- | --- | --- | --- |
| D277 | Medium | Five paths forced smooth scrolling when revealing a control, opened group or selected thumbnail. They now read the motion preference on every jump, including after a change while editing. | KEY-9 · [Motion](foundations.md#motion) | `Sidebar.test.tsx`, `filmstrip.test.tsx`, Eye |
| D278 | High | People and things described recognition as server-only. The empty state now mentions computers connected by the owner as helpers in both languages. | TRUST-1 · [AI and data](trust.md#ai-and-data) | `things.test.tsx` |
| D279 | Medium | Guidance excluded all automatic analysis, consent prompts on update and translated messages. The rules now distinguish enabled analysis, separate phone consent and both interface languages. | AI-3, DLG-3, WORD-2 · [Trust](trust.md#ai-and-data) | `phoneConsent.test.tsx`, Eye |

### 30 December 2026

[Finding missing content](recovery.md) brings the cases together. The same count of zero had led to different advice for similar tasks and to identical advice for different problems.

| No. | Weight | What changed | Rule | Guard |
| --- | --- | --- | --- | --- |
| D303 | High | People and things could invite someone to start recognition or name a person when all entries were hidden. The temporary switch explains the scope and the names of revealed links include their hidden state. | FB-19, KEY-12 · [Hidden and archived items](screens.md#hidden-and-archived-items) | `things.test.tsx` |
| D304 | Medium | With every project archived, the page suggested creating a project. It now leads to the archive and explains how to bring one back. | FB-19 · [Hidden and archived items](screens.md#hidden-and-archived-items) | `ProjectIndex.test.tsx` |
| D305 | High | At 360 × 640 with 200 % text the library hid the way out of a search behind navigation. The column can scroll past the controls and the result uses the space available. | LAY-10, FB-12 · [Keep the way back in reach](recovery.md#keep-the-way-back-in-reach) | Eye |
| D286 | Medium | The German clear action ran past the right edge and squeezed the individual filters out of sight. A narrow strip keeps a named clear button and lets each filter scroll into reach. | FORM-10, LAY-14 · [Active filters](components.md#active-filters) | `ActiveFilters.test.tsx`, Eye |
| D287 | Medium | Removing filters could leave keyboard focus on the document. The next filter, its neighbour at the end or the filter button now receives it, including after clearing an empty view. | KEY-13 · [Active filters](components.md#active-filters) | `ActiveFilters.test.tsx`, `Library.test.tsx`, `ProjectIndex.test.tsx`, `TopBar.test.tsx`, `openLargeProject.test.tsx` |
| D288 | Medium | Projects repeated "Clear all" and photos gave no status when the last photos arrived. Both now use a single result pattern with a heading, a scoped action and a status for the message. | FB-20, LAY-19 · [Empty page](components.md#empty-page) | `NoResults.test.tsx`, `ProjectIndex.test.tsx` |
| D289 | Medium | A retry could start a second request while the first was pending. The shared button shows progress and blocks duplicates until the request settles. | FB-16, BTN-5 · [Message](components.md#message) | `loadFailed.test.tsx` |
| D290 | Medium | The gallery offered actions for missing content that did nothing. It now lets readers try the outcome, repeat it and compare six causes. The touch check also exercises the tab and the thumbnail choice individually. | BUILD-6 · [Try both sides of the action](recovery.md#try-both-sides-of-the-action) | `recoveryExample.test.tsx`, Audit |
| D291 | Medium | A failed refresh replaced the people already on screen with an error. The last successful list and its visibility switch now remain usable during a retry. | FB-16, FB-18 · [Decide what to show](recovery.md#decide-what-to-show) | `things.test.tsx` |
| D292 | Low | At 844 × 390 the final letter of “Farbprofile” stood alone below the rest. The landscape rail and the page inset share a width that fits the word. The audit reports words split inside a navigation label. | NAV-3, LAY-14 · [Navigation](components.md#navigation) | Audit, Eye |

### 29 December 2026

The [review of 29 December 2026](review-2026-12-29.md) covered the earlier findings and identified 47 more (D222 to D262, D264 to D266 and D300 to D302).

| No. | Weight | What changed | Rule | Guard |
| --- | --- | --- | --- | --- |
| D26 | Medium | A shared gallery omitted the sender and visitors had no button for the next photo. The viewer now shows the sender when known and an arrow on each side, even on a phone. | P8, INPUT-1 · [Views that fill the window](screens.md#views-that-fill-the-window) | `VisitorPage.test.tsx` |
| D27 | Medium | On a phone, the menu of an open project photo listed 20 commands. It now groups them under "Actions", "Photo info", "Share" and "Project". | MENU-5, MENU-6 · [Menu](components.md#menu) | `TopBar.test.tsx` |
| D29 | Medium | Settings and toolbars marked a selected segment differently. Both now use the same fill and inner edge. Tabs still distinguish a change of panel. | FORM-5, FORM-6 · [Segments](components.md#segments) | `SegmentedChoice.test.tsx`, `choices.test.ts` |
| D30 | Medium | The same photo had a black background in the library and a gray one in a project. The library, projects and comparisons now share the chosen neutral gray. "Only the photo" and slideshows use black. | PHOTO-9 · [Photos](patterns.md#photos) | `PhotoViewer.test.tsx`, `CompareDialog.test.tsx`, Eye |
| D31 | Medium | Analyzing older photos gave no warning about time or plan use. Before starting, the user now sees where the photos go, how the plan applies and when estimates are unavailable. | AI-7 · [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | `ai.test.tsx` |
| D33 | Low | In "Where else?", "Comparing your photos…" gave no sign of progress. Longer comparisons now show seconds elapsed. | FB-3 · [Progress](components.md#progress) | `things.test.tsx` |
| D34 | Low | An AI suggestion shrank the stars on a phone to 32 px. It now sits above the ratings when space is tight. Each star keeps a 44 × 44 px target even when comparing four photos. | SPACE-2, SCREEN-5 · [Distances](foundations.md#distances) | `CullingBar.test.tsx`, `CompareDialog.test.tsx`, Eye |
| D36 | Low | At 1440 px, opening the assistant left room for only two project photos per row. By default the panels now leave at least half the usable project width for photos. | LAY-13 · [Layout](patterns.md#layout) | `panelFit.test.ts`, Eye |
| D38 | Low | Some field outlines and slider tracks had a contrast of 1.4 to 1. Both themes now give them at least 3 to 1 against their surroundings. | KEY-8 · [Colours](foundations.md#colours) | `designSystem.test.ts` |
| D40 | Low | Dialog fields mixed 8 and 14 px corners. They now use the shared card radius, with round ends for search fields. | SHAPE-1 · [Fields](components.md#fields) | `structure.test.ts`, `designSystem.test.ts` |
| D42 | Low | Older controls used hard-coded fallback colours, custom button styles and numbered levels. They now use shared colours, buttons and names for each level. | COL-2, BTN-2, SHAPE-3 · [Limits](#limits) | `rules.test.ts`, `designSystem.test.ts` |
| D43 | Low | A failed Android download opened a system alert or failed silently. Arciva now reports the failure in the app and checks permission for mobile data again on retry. | FB-11, FB-7, SAVE-4 · [Sending and saving](patterns.md#sending-and-saving) | `native.test.tsx`, `largeFiles.test.tsx` |
| D60 | Medium | The collage editor lacked Settings, the guide and "Log out". Draft editors now offer all three and save before opening Settings or logging out. For a project photo on a phone, the grid menu still holds the guide and "Log out". | SCREEN-2 · [Where things live](screens.md#where-things-live) | `CreationEditor.test.tsx`, `TopBar.test.tsx` |
| D61 | Low | The collage editor put "Export" after the assistant and hid import progress on upright phones. Progress now stays in the header. "Export" comes before the assistant on a desktop and moves into the phone menu. | SCREEN-1, FB-5 · [Views that fill the window](screens.md#views-that-fill-the-window) | `CreationEditor.test.tsx` |
| D62 | Medium | Filters, search and tile size differed between the library and projects. "Filters" now opens a popover or sheet, `/` focuses search, and both photo grids offer a size slider on wide screens and pinch on phones. | LAY-9 · [Search, filters and thumbnail size](screens.md#search-filters-and-thumbnail-size) | `Library.test.tsx`, `TopBar.test.tsx` |
| D63 | Medium | The desktop project grid gave no visible way to select several photos. Every tile now has a selection circle and the count appears beside "Actions". | SCREEN-4, SEL-5, SEL-7 · [Project](screens.md#project) | `gridSelection.test.tsx`, `editSeveral.test.tsx` |
| D64 | Medium | The arrows for changing photos appeared in four places. In the library and projects they now sit beside the position, below the photo on a desktop and in the header on a phone. | SCREEN-7, PHOTO-9, INPUT-1 · [Where things live](screens.md#where-things-live) | `PhotoViewer.test.tsx`, `leaveTool.test.tsx` |
| D65 | Medium | Zoom buttons used a factor of 1.5 in the library and 1.2 in a project. Buttons and keys now use 1.2 in both and in comparisons. Desktop comparisons place zoom at the bottom right. | INPUT-4, SCREEN-6 · [An open photo](interactions.md#an-open-photo) | `ZoomControls.test.tsx`, `CompareDialog.test.tsx` |
| D66 | Medium | Import moved between the header, side panel and grid and gave little clue where files would go. Each header or its menu now says whether photos go to the library or the current project. | SCREEN-3 · [Importing photos](screens.md#importing-photos) | `projectImport.test.tsx`, `Library.test.tsx`, `ProjectIndex.test.tsx` |
| D67 | Low | Tools and actions changed order as panels folded or a phone replaced the desktop layout. "Info" now precedes "Edit", "Versions" precedes "Reset all", and "Share gallery" comes before turning photos wherever they appear together. | LAY-9, EDIT-7 · [Layout](patterns.md#layout) | `InspectorPanel.test.tsx`, `Sidebar.test.tsx`, `Library.test.tsx` |
| D69 | Low | Galleries, ratings, tile size and the assistant changed layout at unrelated widths. They now share the same phone and desktop layouts and fit labels and controls to the room in each bar. | LAY-1 · [Layout](patterns.md#layout) | `useCompactLayout.test.ts`, `GalleryPage.test.tsx`, `CullingBar.test.tsx` |
| D70 | Low | The Projects header scrolled away and the phone view lacked a title. Projects, "Where else?" and received photos now share the page frame, with one title on a phone and scrolling confined to the content. | LAY-2, LAY-3 · [Layout](patterns.md#layout) | `ProjectIndex.test.tsx`, `things.test.tsx`, `Share.test.tsx` |
| D72 | Medium | In the library on a phone, "More" hid the commands for turning selected photos. "Turn" now opens the available directions directly from the selection bar. | SEL-7 · [Action bar](components.md#action-bar) | `ActionBar.test.tsx`, `Library.test.tsx` |
| D73 | Medium | Escape left several photos selected and Delete could remove the whole group. On a desktop, a click selects in a project and opens in the library and trash. Escape keeps one selection in a project and clears it elsewhere. | SEL-1, INPUT-2 · [A photo in a grid](interactions.md#a-photo-in-a-grid) | `editSeveral.test.tsx`, `Library.test.tsx`, `Trash.test.tsx` |
| D74 | Medium | Holding a finger on a project photo opened a menu on wide touch screens. A long press now selects the photo at any width. | INPUT-3 · [A photo in a grid](interactions.md#a-photo-in-a-grid) | `projectGridMenu.test.tsx` |
| D75 | Medium | On a phone, some views required gestures to zoom, hide controls or move to the next photo. The library and projects now offer buttons for all three in both orientations. Even while a preview is missing the user can bring the controls back. | INPUT-1, INPUT-5 · [An open photo](interactions.md#an-open-photo) | `PhotoViewer.test.tsx`, `ZoomControls.test.tsx` |
| D76 | Medium | Delete could remove a photo with focus on a slider, and Escape saved a typed value and ended the tool. Delete now leaves the photo in place and Escape discards the entry while keeping the tool open. | INPUT-7, EDIT-4, EDIT-6 · [Keys](interactions.md#keys) | `toolKeys.test.tsx` |
| D78 | Low | Looks and layers lacked a reset beside their names. Resetting a look now works like choosing "None". Resetting a layer restores its values and preserves its mask and place. | EDIT-8, LAYER-7 · [A slider](interactions.md#a-slider) | `LayersTool.test.tsx`, `QuickFixPanel.test.tsx` |
| D79 | Medium | Arrow keys could switch photos during an edit and closing the panel left the tool active. The keys now stay with the tool until it closes with its panel. Repair marks have 44 × 44 px targets. | EDIT-9, INPUT-6, INPUT-9 · [Tools on the photo](interactions.md#tools-on-the-photo) | `leaveTool.test.tsx`, `PhotoToolOverlay.test.tsx` |
| D80 | Medium | The rules overlooked the last tab for layers on phones, and the mask brush lacked keys for softness. The rules now locate "Layers" and "Mask". Comma hardens the brush edge and period softens it. | LAYER-1, LAYER-5 · [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx`, `PhotoToolOverlay.test.tsx` |
| D81 | Low | The guide and `?` disagreed and both omitted shortcuts. They now cover the same actions for the current page, tool and focus, including new projects, lines and handles. | KEY-5 · [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `shortcuts.test.ts`, `AppMenu.test.tsx` |
| D166 | High | Closing the desktop window stopped a running import without asking. The window now asks before interrupting an active or paused upload. Cancelling leaves the work in place. | DLG-4 · [Dialogs](patterns.md#dialogs) | `test_window_close.py`, `ImportStatus.test.tsx`, Eye |
| D203 | Medium | "Copy edits", "Paste edits", "Pick" and "Reject" showed icons alone. Each pair now shows words where both fit and keeps accessible names and tooltips in narrow bars. | BTN-8 · [Icons](foundations.md#icons) | `QuickFixPanel.test.tsx`, `CullingBar.test.tsx` |
| D206 | Medium | The assistant appeared late and shifted nearby header buttons by up to 140 px. The header now reserves its space while the AI status loads. | LAY-17 · [What stays in place](patterns.md#what-stays-in-place) | `AppNav.test.tsx`, `TopBar.test.tsx` |
| D210 | Low | The library showed a photo without its project edits and gave no reason. It now identifies the original and opens the same photo in the project the user chooses. | PHOTO-9 · [Photos](patterns.md#photos) | `PhotoViewer.test.tsx`, `openLargeProject.test.tsx` |
| D211 | Low | Offline, missing looks and albums had no explanation. Both now say what is waiting, keep available entries usable and offer a retry after a load failure. | FB-16, FB-18 · [Progress](components.md#progress) | `LooksTool.test.tsx`, `Library.test.tsx` |
| D212 | Low | The menu entries for exporting, adding to a project and sharing a gallery gave no sign of a further step. Entries that ask for input now end in "…" in both their text and accessible name. | MENU-3 · [Menu](components.md#menu) | `PhotoViewer.test.tsx`, `TopBar.test.tsx`, `Library.test.tsx` |
| D222 | High | Sending a gallery selection just after choosing another photo could send the earlier selection to the photographer. "Send selection" now waits for all choices and stars to be saved and lets visitors retry failed changes. | SEL-9, SAVE-4, SAVE-8, FB-7, FB-8 · [Sending and saving](patterns.md#sending-and-saving) | `VisitorPage.test.tsx` |
| D223 | High | While the trash was being emptied, "Cancel" still closed the dialog and deletion continued. Busy dialogs now disable the standard ways to close them. A separate stop action still works where available. | DLG-6, DLG-7, FB-13 · [Dialog](components.md#dialog) | `ModalShell.test.tsx` |
| D224 | High | A phone exporting a JPEG offered settings it ignored, including PNG and watermarks. It now offers only settings and presets it can apply and restores the server choices on reconnection. | FORM-18, KEY-12, P5 · [One place for one thing](patterns.md#one-place-for-one-thing) | `ExportDialog.test.tsx` |
| D225 | High | Opening the password field of a protected gallery and saving it blank removed protection. The gallery now keeps its password unless the owner explicitly replaces it or confirms removal. | FORM-17, FORM-18, BTN-4, P4 · [One place for one thing](patterns.md#one-place-for-one-thing) | `Galleries.test.tsx`, `test_galleries.py` |
| D226 | High | The collage editor still showed "Saved" after an edit and lost the change on Back if saving failed. Drafts now show "Not saved" immediately. Leaving waits for the save or a choice to retry, keep editing or discard changes. | SAVE-3, SAVE-4, SAVE-7, DLG-4 · [Sending and saving](patterns.md#sending-and-saving) | `CreationEditor.test.tsx`, `BookEditor.test.tsx`, `FilmEditor.test.tsx` |
| D227 | High | On Android, the backup page said "Everything is backed up" when the queue was empty even if uploads had failed or files were too large. Backup now separates failed, oversized and waiting files and reports missing access or counts. | P7, FB-8, SAVE-4 · [Sending and saving](patterns.md#sending-and-saving) | `BackupSettings.test.tsx` |
| D228 | High | Opening Settings marked new devices as seen even when the user never scrolled to the device list. The notice now stays until every new device in the current list comes into view or the user confirms the login. | FB-10, FB-9 · [Feedback](patterns.md#feedback) | `GeneralSettingsDialog.test.tsx`, `accounts.test.tsx` |
| D229 | Medium | Switching a panorama from "Automatic" to "Flat" and back too quickly enabled "Merge" with a broken preview. "Merge" now waits for the latest preview, and a retry keeps the chosen settings. | FB-7, FB-16, P7 · [Message](components.md#message) | `MergeDialog.test.tsx` |
| D230 | High | In a narrow project grid, Ctrl+A followed by Delete could remove photos without showing selection marks or a count. Keyboard selection now shows ticks, a count and actions, even after resizing. | SEL-3, SEL-5, SEL-9, KEY-12 · [A photo in a grid](interactions.md#a-photo-in-a-grid) | `compactSelectionKeys.test.tsx` |
| D231 | High | With "Edit all" on, opening a fourth photo outside a selection of three could leave the panel showing the wrong count. The count, sliders, looks, turns and resets now include the open photo exactly once. | EDIT-20, SEL-9 · [Exposure in a project](designing.md#exposure-in-a-project) | `editSeveral.test.tsx` |
| D232 | High | If the chosen gallery disappeared while the list refreshed, adding photos could create a new shared gallery. The dialog now keeps the destination on retry and waits for another choice if that gallery disappears. | SEL-9, KEY-12, FB-16 · [Choosing](patterns.md#choosing) | `ShareGalleryDialog.test.tsx` |
| D233 | High | The import queue said "All have arrived" after uploads failed and hid some failed files and folders in long lists. The queue now shows every failure and offers a retry. "Hide queue" leaves the import running, and "Stop import" skips files still waiting. | FB-7, FB-8, FB-13, SAVE-4, SAVE-6 · [Progress](components.md#progress) | `ImportStatus.test.tsx`, `ImportDialog.test.tsx` |
| D234 | High | In a shared gallery, one press deleted a comment or reply for good without asking. A question now appears on the item with focus on "Keep". | P4, UNDO-2, BTN-13 · [Deleting and undoing](patterns.md#deleting-and-undoing) | `GalleryPage.test.tsx`, `VisitorPage.test.tsx` |
| D235 | Medium | On a server that required a second factor, Settings still asked for a password and code to turn it off, then refused. The account page now explains the requirement and shows the current state in place of that action. | FORM-18, FORM-12 · [Checkbox and switch](components.md#checkbox-and-switch) | `accounts.test.tsx`, `test_accounts.py` |
| D236 | Medium | After a wrong current password, the account form showed the error by the buttons and left focus there. The form now keeps the entries, puts the error beside the rejected field and focuses it. | FORM-2, FORM-15, SAVE-3 · [Fields](components.md#fields) | `accounts.test.tsx` |
| D237 | Medium | After a network change, Settings told the owner to select "This home network" again, but pressing the selected option did nothing. The owner can now choose "Allow access on this network" and retry if needed. | FORM-9, SAVE-6, WORD-1 · [Option cards](components.md#option-cards) | `NetworkSettings.test.tsx` |
| D238 | Medium | A failed settings request hid the download for all originals and made "Stack RAW and JPEG pairs" look off. Each setting now shows when it is loading, offline or unavailable, with a retry for the failed request alone. | FB-14, FB-16, FB-18 · [Progress](components.md#progress) | `GeneralSettingsDialog.test.tsx`, `PairSettings.test.tsx` |
| D239 | High | On iPhone and iPad, logging in or creating the first account over an unencrypted home network showed no warning. Both forms now check the actual server address and warn above the submit button. | P3, FB-8 · [Message](components.md#message) | `accounts.test.tsx` |
| D240 | Medium | Entering an invalid address in the German phone app showed an English error without returning focus to the address field. The app now translates the error, keeps the address and focuses the field. | WORD-2, FORM-2 · [Fields](components.md#fields) | `native.test.tsx` |
| D241 | Medium | On first use, pressing Android Back on the server address form closed the app. Back now returns to the choice between phone and server and keeps the form open during a connection attempt. | P8, INPUT-6 · [Three ways in](interactions.md#three-ways-in) | `firstPage.test.tsx` |
| D242 | High | When connecting another computer or storage, Arciva could give it an address that worked only in the iOS app or on the computer running Arciva. The dialog now gives the server’s network address or explains how to make it available. | P3, P8, DLG-9 · [Dialogs](screens.md#dialogs) | `Devices.test.tsx` |
| D243 | Medium | Sharing a gallery link could fail silently, while failed shares of collages or social media images triggered an unwanted download. The user can now retry with the same content, copy the link or download the files. | FB-7, SAVE-4, SAVE-6 · [Sending and saving](patterns.md#sending-and-saving) | `ShareGalleryDialog.test.tsx`, `ExportCreationDialog.test.tsx`, `SocialMediaExportModal.test.tsx` |
| D244 | Medium | Even with AI on, the comparison had no button to open the assistant on a touch screen. The comparison now offers a button that opens the assistant with the compared photos available on the server. | AI-5, INPUT-1, AI-9 · [Assistant](components.md#assistant) | `CompareDialog.test.tsx` |
| D245 | Medium | After three seconds in a slideshow, the controls disappeared even when a button had keyboard focus. Tab and Shift + Tab now reveal the controls and keep them visible while a control has keyboard focus. | KEY-1, KEY-3, DLG-7 · [Controls on photos](components.md#controls-on-photos) | `Slideshow.test.tsx` |
| D246 | Medium | When "Auto" or film development failed on some photos, the error disappeared and there was no way to retry just those photos. The alert now keeps "Try again" for missing results beside "Undo" for successful edits. | FB-7, SAVE-4, EDIT-13 · [Auto](interactions.md#auto) | `useAutoAdjust.test.tsx`, `film.test.tsx`, `editSeveral.test.tsx` |
| D247 | Medium | At 390 × 844 px, the targets for entering exposure and the border size of a social media image measured only 22 × 32 and 33 × 32 px. The value, its field and the reset button now each have a separate 44 × 44 px touch target. | SPACE-2 · [Slider](components.md#slider) | `QuickFixSlider.test.tsx`, Eye |
| D248 | Medium | The audit accepted blank grids, missed phone filters and colour tools and overlooked touch targets between 40 and 43 px. It now checks the expected view before each screenshot, includes 1024 px and flags touch targets below 44 px on either axis. | LAY-14, SPACE-2, KEY-12 · [Before you look](reviewing.md#before-you-look) | `audit.test.js` |
| D249 | High | Doubling the browser font size while Arciva was open left parts of Projects and Library beyond the right edge even at 1440 px. The layout and header now respond to text size changes without waiting for a window resize. | LAY-14, LAY-1 · [Layout](patterns.md#layout) | `useCompactLayout.test.ts`, `AppNav.test.tsx`, Eye |
| D250 | Medium | The design system gallery extended 77 px beyond a 360 px screen and 47 px beyond a 390 px screen. Examples now fit their cards, choices wrap and tabs have 44 px touch targets. | LAY-14, SPACE-2 · [Seeing it](README.md#seeing-it) | `design-system.js`, Eye |
| D251 | Medium | On a desktop, a missing page and the empty page for importing shared files lacked a main heading. Both now keep one main heading as the content changes. | KEY-7, KEY-11 · [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `NotFound.test.tsx`, `Share.test.tsx` |
| D252 | Medium | Some Linux fonts showed an empty box in place of a rating or suggestion star. The tile now draws the star, shows the number and includes the rating in the photo's accessible name. | ICON-1, ICON-4 · [Icons](foundations.md#icons) | `gridSelection.test.tsx`, `Similar.test.tsx` |
| D253 | Medium | The visible ends of a choice group could be only 38 px high and narrow editor tabs only 39 px wide. Each option and tab now has its own 44 px touch target. | SPACE-2 · [Distances](foundations.md#distances) | `choices.test.ts`, Audit |
| D254 | Medium | The assistant suggested the wrong colour keys and named controls that people could not find. It now uses the shortcuts and control names for the current view. | AI-11, KEY-5 · [Context and guidance](agents.md#context-and-guidance) | `test_agent_tools.py` |
| D255 | Low | At 360 px with large German text, four destinations used the space reserved for three. Only a bar with three destinations now uses the larger labels. | NAV-1, LAY-14 · [Navigation](components.md#navigation) | `AppNav.test.tsx`, Eye |
| D256 | Medium | At 1440 px the German project header left a single letter of the name beside the grid controls. At 360 px the name broke off mid-word. The header now makes room for the name before adding labels, with up to two lines on a phone. | LAY-11, LAY-14 · [Header](components.md#header) | `TopBar.test.tsx`, Eye |
| D257 | High | Pick and Reject could disappear from the project bar as the window or the panels changed width. Both buttons keep their targets and show their labels when the pair has room. | SCREEN-5, SPACE-2 · [Project](screens.md#project) | `CullingBar.test.tsx`, Eye |
| D258 | Medium | On a phone, the footer hid the background colours in the social media image dialog. In landscape it also cut off the last format. The compact view now shows all five ratios, the preview, background colours and the primary action together at the usual text size. | SCREEN-11, FORM-5, SPACE-2, LAY-14 · [Social media image](screens.md#social-media-image) | `SocialMediaExportModal.test.tsx`, `audit.test.js`, Audit |
| D259 | Medium | Resizing a project panel with the arrows also moved to a different photo, dropped the selection and moved focus. The divider now keeps the keys even when closed. Both dividers move in the direction of the arrow, as when dragged. | SCREEN-9, INPUT-7 · [Panels](interactions.md#panels) | `toolKeys.test.tsx`, Eye |
| D260 | Medium | On keyboards that use AltGr for square brackets, changing the brush size could hide the project overview. The mask and repair brushes now accept either form of AltGr. Alt with a bracket still controls the panel. | LAYER-5, INPUT-7 · [Layers and masks](interactions.md#layers-and-masks) | `toolKeys.test.tsx`, Eye |
| D261 | High | In the draft editor at 360 px, Next page ran off the right edge. With 200% text and a notice, the preview disappeared and Redo was cut off even in a one-page collage. The controls now wrap and the preview shares a scroll area with settings when space runs out. | SCREEN-12, LAY-14 · [Draft editor](screens.md#draft-editor) | `CreationEditor.test.tsx`, `BookEditor.test.tsx`, Eye |
| D262 | Medium | A photo on a page of a book had only 5 × 3 px to tap. Another item could cover it completely. Small and covered items can now be chosen by name. A tiny item has a single resize handle. Done returns focus to the page. | SCREEN-12, SPACE-2, INPUT-9 · [Draft editor](screens.md#draft-editor) | `CreationEditor.test.tsx`, Eye |
| D264 | High | A failed check left the login form in place indefinitely, blocking the first account. Arciva now explains the failure and offers a retry. The check resumes when the connection returns. | SCREEN-13, FB-16, FB-18 · [Logging in](screens.md#logging-in) | `accounts.test.tsx`, Eye |
| D265 | Low | At 360 px the phone cut off German page titles, including "Collagen, Bü…", even though a second line could fit. Page titles now wrap only when needed. A long gallery name can still end in an ellipsis. | LAY-4, LAY-11 · [Header](components.md#header) | `AppNav.test.tsx`, Eye |
| D266 | Medium | On a phone with text at 200%, a draft name shrank to one letter and the details occupied ten lines. The list now switches to one column. The name can use two lines and the menu has its own space beside the details. | SCREEN-14, LAY-14, SPACE-2 · [Draft list](screens.md#draft-list) | `Creations.test.tsx`, Eye |
| D300 | High | Closing Settings while turning on a second factor could dismiss the recovery codes before the user kept a copy. The dialog now waits for activation and stays open until the user chooses "I have kept them". | DLG-4, DLG-7, SAVE-3 · [Dialogs](patterns.md#dialogs) | `GeneralSettingsDialog.test.tsx` |
| D301 | High | In a shared gallery, changing photos or closing the comments could erase an unfinished comment and its mark on the photo. The open gallery now keeps each draft with its photo, even if a reply arrives late. | DLG-4, SAVE-3 · [Dialogs](patterns.md#dialogs) | `VisitorPage.test.tsx` |
| D302 | Medium | On a new server, a slow reply briefly showed "Log in" and asked password managers for the current password. The card now says what it is checking and waits for the server before showing any fields. | SCREEN-13, FB-14, FORM-3 · [Logging in](screens.md#logging-in) | `accounts.test.tsx`, Eye |

### Earlier reviews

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

## Outside the interface

Four observations have no finding number because they concern processing and storage.

- **Gray counts as red** in the renderer when single colours are changed, as HSL has no hue for gray. It stays, because photos that are edited already would look different.
- **The first search for objects** in a photo takes about 22 seconds of the processor on a Raspberry Pi 5. After that, the answer is kept.
- **"Auto" turns two narrow alleys** of the test photos to 0.7 to 2.7° beside what looks straight.
- **After a crash of the browser,** a file that is imported again within ten minutes stands there twice: as the photo, and as a place "Not uploaded". The server cannot know earlier that nobody sends the first one any more. The place can be moved to the trash.

## Which pull request repaired what

The earlier work on D186 to D219 spanned several pull requests. The review of 29 December combines the remaining repairs and new findings in one pull request. To preserve numbers already published, including D280–D285 in the [visitor review](#shared-gallery-for-visitors), the draft findings D220, D221 and D263 from #677 now appear as D300, D301 and D302 respectively. The follow-up on missing content lists D267–D269 as D303–D305 and D270–D276 as D286–D292.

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
| [#677](https://github.com/JoMe92/arciva/pull/677) | [Review of 29 December 2026](#29-december-2026), [finding missing content](#30-december-2026) and [platform and trust](#platform-and-trust-review-on-30-december-2026) |
| [#681](https://github.com/JoMe92/arciva/pull/681) | D263 |
| [#684](https://github.com/JoMe92/arciva/pull/684) | D267 to D274 |

## Limits

`rules.test.ts` counts what older code still does and new code must not. A number may only become smaller: whoever repairs some of them lowers it in the test, in the same pull request. What has the number 0 is done, and stays that way.

`formats.test.ts` does the same for dates and numbers that are written outside of `shared/format.ts`.

`states.test.ts` names the files that still have a badge, a bar or a loading text of their own, with their number.
