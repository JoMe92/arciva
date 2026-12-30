# Screens

What is where on every screen. A new screen takes its regions from here, and a review compares a screen with its map. If the app and this page differ, that is a [finding](findings.md).

First [choose a place for the task](designing.md#choose-a-place), then use the [screen rules](rules.md#screens) and the maps below. [Patterns](patterns.md#layout) explains the three layouts. [Make room](designing.md#make-room) shows how the same task fits each one, also with chat open.

## The frame

Every screen with a header has the same regions in the same order. Only the content scrolls.

```text
Desktop                                   Phone                  Phone on its side
┌───────────────────────────────────────┐ ┌──────────────────┐   ┌───┬──────────────────────┐
│ header: places · state · actions · ⋮  │ │ ‹ title    ◔ ✦ ⋮ │   │ n │ ‹ title        ◔ ✦ ⋮ │
├───────────────────────────────────────┤ ├──────────────────┤   │ a ├──────────────────────┤
│ second row: pages of the place        │ │ news             │   │ v │ content              │
├───────────────────────────────────────┤ ├──────────────────┤   │   │                      │
│ news that waits for an answer         │ │ content          │   │   │                      │
├──────┬─────────────────────────┬──────┤ │                  │   │   │                      │
│ left │ content                 │ right│ │                  │   │   │                      │
│ panel│                         │ panel│ ├──────────────────┤   │   │                      │
│      │                         │      │ │ notice           │   │   │                      │
│      │ notice                  │      │ ├──────────────────┤   │   │                      │
└──────┴─────────────────────────┴──────┘ │ navigation       │   └───┴──────────────────────┘
                                          └──────────────────┘
```

| Region | Holds | Built with |
| --- | --- | --- |
| Header | Where the user is, the state of the app, and what can be done with the page | `AppHeader` in `AppNav.tsx`; in a project `TopBar.tsx` |
| Second row | The pages below a place, on a desktop | `navPages.ts` |
| News | What waits for an answer. It takes its height from the page | `PageNotices.tsx` |
| Panels | What belongs to the content and is not always needed. On a phone, one at a time takes the place of the content | `Sidebar.tsx`, `InspectorPanel.tsx` |
| Content | The photos, or the page in `.page` with its `PageTitle.tsx` | |
| Notice | One sentence about what just happened, above the navigation | `NoticeBar.tsx` |
| Navigation | The places of the app. Inside a project: the parts of the project | `BottomNav` in `AppNav.tsx`, `MobileNav` in `MobileComponents.tsx` |

A view that fills the whole window (an open photo of the library, comparing, the slideshow, the editor of a collage) has no navigation. It has a way back at the top left, and Escape leaves it.

## Where things live

One kind of thing has one place. This table is the first thing to check when a control is added.

| What | Desktop | Phone | Rule |
| --- | --- | --- | --- |
| Places of the app: Projects, Library, Archive, Color profiles | Header, after the logo | Bar at the bottom; on its side at the left | NAV-3 |
| Way back | The navigation; in a project the word "Projects" before its name | Arrow at the left of the header | LAY-5 |
| Title | Marked place of the navigation, and the title of the page | In the header | LAY-4, LAY-11 |
| State of the app: progress of an import, saving | Header, between the title and the actions | The same. Projects show saving problems. Draft editors keep the save state visible throughout | SCREEN-1, FB-5 |
| [Importing photos](#importing-photos) | Header, with its word where it fits | Header, import icon in the library and project, "+" on Projects | SCREEN-3 |
| Other actions of the page | Header, with words where there is room | Menu ⋮ | LAY-11, LAY-12 |
| Assistant | Header, before the menu | The same, as an icon | SCREEN-1 |
| Settings, user guide, logging out | Menu ⋮, last in the header. Where there is room, "Settings" moves to a button beside it | Menu ⋮. Only "Settings" stays here when a project photo is open | SCREEN-2 |
| How a list is sorted | Above the list, at the right | Above the list | LIST-5 |
| Active filters | Above the list | One line above the list; on its side a button in the header that removes all | FORM-10 |
| Number of chosen photos, and what is done with them | Together, beside the number | Bar at the bottom, in place of the navigation; on its side at the left | SCREEN-4, SEL-7 |
| Stars, pick, reject, colour label | Below the photo and below the grid | Below the photo; below the grid while choosing | SCREEN-5 |
| Zoom | On the photo, bottom right | The same buttons, plus pinch and double tap. One set in the header when comparing | SCREEN-6, INPUT-1, INPUT-4 |
| Before and after | On the photo, top right | The same | SCREEN-6 |
| Histogram | Above the tools while "Edit" is open, else on the photo, bottom left | On the photo, top left, with a switch beside undo | SCREEN-6 |
| Which photo of how many, then the arrows for the previous and next photo | Below the photo | In the header, with the position under the title, even on its side | SCREEN-7, INPUT-1, PHOTO-9 |
| Parts of the edits: Develop, Light, Color, Crop, Detail, Looks, Retouch | Below the layers, above the tools, each with a symbol and a word | First row of the panel. The last part is called "Layers" and includes retouching. The row below has the tools of the part, and undo at its end | EDIT-7 |
| Versions of the edits, "Reset all" | Beside each other above the tools | In that order below the tools of every part | LAY-9, EDIT-8 |
| Info and Edit of a photo | Tabs of the panel on the right | In that order after "Photos" in the navigation | LAY-9, SCREEN-8 |
| What just happened, with "Undo" | Bottom of the content | Above the navigation | FB-6 |
| What waits for an answer | Above the page | Above the page, one at a time | FB-9 |

In a collage, book or film, the same menu ⋮ has the actions of the draft first and the three entries for the app below them on both layouts. The guide opens in a new tab. Before opening the settings, which can reload the page, or logging out, save the latest changes. If saving fails, keep the draft open with the way to recover.

The exception for an open project photo on a phone comes from [adaptive-layout](../../openspec/specs/adaptive-layout/spec.md#requirement-menus-with-usable-entries). Return to the grid for the guide and "Log out".

## Search, filters and thumbnail size

Projects, the archive, a project and the library use the same path (LAY-9, KEY-5, FORM-10).

- **Search** with `/` goes straight to the field. On the list of projects and in the library it is in sight, before **Filters**. People start there by looking for a name. A project already has a row for the photo count, comparison and order between two panels. Its search is the first field in **Filters** so the grid keeps its height, especially at 360×640. The shortcut opens the panel and focuses the field. Tapping **Filters** leaves the phone keyboard closed.
- **Filters** has the funnel and the number of criteria in its panel. A search counts there only in a project, where it is inside. Open a popover at the button, or a sheet on a phone. Keep the matching count on the button back to the results, at the top on a phone on its side. Escape returns without undoing choices. When choosing photos inside another dialog, keep its filters inside it as well (DLG-2).
- **Size** stands just before **View** in wide desktop photo grids. It sets the minimum width of a thumbnail. Library tiles need room for names and dates. Project tiles can be smaller and fit at most six across. Each grid keeps its own desktop width. On phones both use the same pinch and **Settings → Thumbnails**, leaving the space for photos. Project cards have names, project details and their own menu, so their columns follow the available width. Lists and open photos have no thumbnail slider.

## Importing photos

**SCREEN-3.** Use the same import icon and destination name in the header or its menu. An empty view repeats that name. A project filter in the library never changes the destination. The import queue shows progress separately.

| Where | Entry | Next step |
| --- | --- | --- |
| Library | "Import photos into the library" | With direct uploads on a touch device, choosing files starts the import. With a mouse, review files or folders in the dialog first |
| Projects | "Import" beside "New project", or "+" when narrow, then "Import photos into the library" | The menu says that choosing files starts the import. Open the library with no project assigned |
| Open project | "Import photos into this project" above the grid, even with both panels closed | The dialog names the project. Choose a source and review the photos before adding them |

The [import specification](../../openspec/specs/photo-import/spec.md#requirement-import-where-the-photos-are-shown) distinguishes device input from layout. A narrow window with a mouse still offers folders. A memory card uses its own review step, where the library also offers to create a project.

## Projects

`ProjectIndex.tsx`, also for the archive.

For a filtered count, translate the whole phrase including the noun after “of”. Try zero of three in German, one of one and a cleared query. The original cards return and focus stays at the filter or search (WORD-2, KEY-13).

```text
Desktop                                              Phone
┌──────────────────────────────────────────────────┐ ┌────────────────────┐
│ ◍ Projects Library Archive ◔ [New] Import ▾ ✦ ⚙ ⋮ │ │ ◍ Projects    ＋ ✦ ⋮│
├──────────────────────────────────────────────────┤ ├────────────────────┤
│ Projects                                         │ │ 12 projects        │
│ 12 projects                                      │ │ Search…  Filters   │
│ Search projects…  Filters                        │ │ active filters     │
│ active filters                                   │ │ ▢ ▢                │
│ ▢ ▢ ▢ ▢ ▢                                        │ │ ▢ ▢                │
│ ▢ ▢ ▢ ▢ ▢                                        │ ├────────────────────┤
└──────────────────────────────────────────────────┘ │ Projects Library … │
                                                     └────────────────────┘
```

- Header: "New project", which is filled, and beside it the "Import" menu with "Import photos into the library" and "Restore a backup…". On a phone, all three are in the menu behind "+". The archive has none of them.
- The title is in the header on a phone and above the list on a desktop. The count, search, filters and tiles scroll together (LAY-2, LAY-3). The key / leads to the search. "Filters" opens a popover, on a phone a sheet.
- A tile opens its project with a tap anywhere. Its menu ⋮ and a right-click have the same entries: open, settings of the project, archive, backup and delete.
- "New project" also has the key N. If the account has no projects yet, offer "Create project" and, for people who can import, "Import photos into the library".

### Hidden and archived items

If a refresh fails, keep the last successful list and its controls alongside the retry. Only a successful answer can establish that there are no entries. See [finding missing content](recovery.md#decide-what-to-show).

**FB-19.** Check what the account has before choosing the message for an empty list. A search or filter that matches nothing keeps its own controls and reset action.

- **Projects.** When every project is archived, show "All projects are in the archive", explain how to unarchive one and link directly to the archive. Keep "New project" in the header or the phone menu. Keep the option to undo the last archive action.
- **People and things.** If every entry is hidden, say so without revealing names or pictures, even with recognition off. Keep one "Show hidden" toggle before the results. It keeps focus when the list changes. Its pressed state applies only to this visit. Returning to the page respects the saved choices.
- When showing hidden entries, include "hidden" alongside the photo count, both on screen and in the link name. Dim only the picture. Let the caption wrap on a phone or with larger text.

### Draft list

**SCREEN-14.** In **Collages, books and films**, show the first page of each draft and give its name up to two lines across the tile. The details below the name leave room for a separate 44 px menu. The link and the menu keep the full draft name, even if the second line ends in an ellipsis (LIST-2, KEY-10, SPACE-2).

At 360 and 390 px check two columns at the usual text size and one at 200 %. Let the preview use the extra width. On a desktop, fit the columns to the space left by the assistant (LAY-1, LAY-14).

## Project

`ProjectWorkspace.tsx`. Two views: the grid and one open photo ("Detail").

```text
Desktop, grid
┌─────────────────────────────────────────────────────────────────────────┐
│ ◍ Projects › Name  ◔ Saved Size [Grid|Detail] Filters Auto Export Share [Import] ✦ ⋮│
├──────────┬───────────────────────────────────────────────┬──────────────┤
│ Project  │ active filters                                │ Photo        │
│  Date    │ 128 photos · 3 rejected hidden · Show   Sort ▾│ [Info][Edit] │
│  Overview│ ▢ ▢ ▢ ▢ ▢ ▢                                   │              │
│          │ ▢ ▢ ▢ ▢ ▢ ▢                                   │              │
│          ├───────────────────────────────────────────────┤              │
│          │ ★★★☆☆  7 of 128  2 selected  Actions ▾  ✓ ✕ ● │              │
└──────────┴───────────────────────────────────────────────┴──────────────┘

Desktop, open photo                           Phone, grid          Phone, open photo
┌───────────────────────────────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│ header as above, without "Size"           │ │ ‹ Name   ◔ ⇪ ✦ ⋮ │ │ ‹ Name      ◔ ✦ ⋮│
├────────┬────────────────────────┬─────────┤ ├──────────────────┤ │   4 of 23        │
│ Project│ active filters      ◐ ⇔│ Photo   │ │ active filters   │ ├──────────────────┤
│        │                        │ [Info]  │ │ 128 photos ⇅ ⚲ ☐│ │                  │
│        │        photo           │ [Edit]  │ │ ▢ ▢ ▢ ▢          │ │      photo       │
│        │                        │         │ │ ▢ ▢ ▢ ▢          │ │                  │
│        │ ▥              − Fit + ⛶│         │ │ ▢ ▢ ▢ ▢          │ ├──────────────────┤
│        ├────────────────────────┤         │ ├──────────────────┤ │ ▫▫▫▪▫▫▫ strip    │
│        │ ▫▫▫▫▪▫▫▫▫ strip        │         │ │ Photos Info Edit │ │ ★★★☆☆ ✓ ✕ ●      │
│        │ ★★★☆☆ 4 of 23 Actions ✓ ✕ ●│     │ │ Project Export   │ ├──────────────────┤
└────────┴────────────────────────┴─────────┘ └──────────────────┘ │ Photos Info Edit…│
                                                                   └──────────────────┘
```

- **Header** (`TopBar.tsx`): the word "Projects" as the way back, the name of the project (a click renames it), progress and the state of saving, then size of the tiles, the view, filters, "Auto", "Export", "Share", "Import", the assistant and the menu. On a phone the grid has "Import" in the header and filters beside the sort order. An open photo leaves both out.
- **Selecting in the desktop grid** starts with a click on a photo. Every tile has a visible circle at the top right to add or remove that photo. The count beside "Actions" reads "1 selected", "2 selected" and so on (SCREEN-4, SEL-7).
- **Three menus:** "Share" makes something out of the photos, "Actions" beside the number of chosen photos changes them, and ⋮ has the project and the application (MENU-6).
- **With a photo open on a phone**, ⋮ shows [tabs by purpose](components.md#menu) for "Actions", "Photo info", "Share" and "Project". The last one includes "Settings". The user guide and logging out stay in ⋮ above the grid.
- **Comparing** two to four selected photos starts with "Compare" above the grid, left of the order, on a phone in the same row. With an open photo it is in the menu "Actions". It is not in the header, where it moved every other control.
- **Left panel "Project"** (`Sidebar.tsx`) and its rail start with "Date" and "Overview", followed by "Collages, books and films" when present. On a phone, "Project" in the navigation keeps the same order.
- **Right panel "Photo"** (`InspectorPanel.tsx`): the tabs "Info" and "Edit". On a phone they are parts of the navigation, and the photo stays visible above the panel, or beside it on a phone on its side (SCREEN-8).
- **Both panels** can be collapsed to a rail and made wider or narrower with the line between them, also with the keyboard. What the user chose is kept (SCREEN-9). Beside the assistant they make room, so that the photo keeps its width.
- **Below the photos** (`CullingBar` in `MobileComponents.tsx`): stars, pick, reject and colour label, and on a desktop which photo of how many and the menu "Actions".
- **On the photo:** zoom at the bottom right, before and after at the top right, the histogram at the bottom left, or above the tools while "Edit" is open. On a desktop, one set of zoom buttons controls the whole comparison. It sits at the bottom right of the last photo, above its ratings (SCREEN-6).
- **While choosing on a phone**, `SelectionBar.tsx` takes the place of the navigation: "Edit", "Export", "More", and removing last.
- **"Only the photo"** (F, a tap or the button beside the zoom) hides the panels, header and strip. On a phone the button **Show the controls** stays within reach.
- **While cropping**, the controls stay in the panel, where they are before as well, and the parts of the edits do not move. "Cancel", "Reset" and "Done" are at the lower edge of the panel, in sight on every screen. Only if the panel is collapsed or shows the information, they are below the photo.

## Library

**Phone permissions.** Check allow, partial access and denial. A person may have both Arciva and Arciva Local. Refer to the current app icon and App info when Android stops asking. Verify that a failed edits-file save explains how to check access in the chosen language, keeps the edits and never reports a saved file. Apply WORD-2 to plugin errors, map controls, tooltips and accessible names as well as visible labels.

**Selection.** On the compact grid mark one, two, four, five and then one photo again. Compare stays in its reserved position. The first row and Done keep their coordinates (LAY-17). Remove the most recent mark and then, on a fresh pair, the earlier one. The one mark left is the photo that opens in Edit, export and a new draft (SEL-9).

`Library.tsx` with `ImageHubBrowser.tsx`. Its pages (map, people, similar photos, shared galleries, trash) share the header and its second row, and have their content in `.page`. [Follow a selection through failure, retry and undo](designing.md#two-photos-in-the-library).

```text
Desktop                                                    Phone
┌────────────────────────────────────────────────────────┐ ┌────────────────────┐
│ ◍ Projects Library Archive          ◔ [Import] ✦ ⚙ ⋮   │ │ ◍ Library   ◔ ⇪ ✦ ⋮│
│ All photos · Map · People · Similar · Shared · … Trash │ ├────────────────────┤
├────────────────────────────────────────────────────────┤ │ [All|Projects|…]   │
│ Source   Search…     Size ━   [Grid|List]  ⇅  Filters   │ │ 5,412 photos Select│
│ Smart albums…                                          │ │ Search…       ⇅ ⚲ 2│
│ active filters                                         │ │ active filters     │
│ All photos   5,412 photos   Select                     │ │ ▢▢▢▢               │
│ ▢ ▢ ▢ ▢ ▢ ▢ ▢                                          │ │ ▢▢▢▢               │
│ ▢ ▢ ▢ ▢ ▢ ▢ ▢                                          │ ├────────────────────┤
└────────────────────────────────────────────────────────┘ │ Projects Library … │
                                                           └────────────────────┘
```

- Header: "Import", filled.
- Above the photos: where they come from ("All", "Projects", "Dates", "Folders"), the search, the size of the tiles, the view, the order, and the filters. Smart albums stand between them and the photos. On a phone, the view and the smart albums are in sight while the filters are open. With "Projects", "Dates" or "Folders", a list of them stands at the left on a desktop and above the photos on a phone.
- Choosing begins with "Select", and on a desktop also with the circle on a tile, Ctrl or Shift. The number of chosen photos stands in the row of the title; on a phone `ActionBar.tsx` takes the place of the navigation.
- An open photo (`PhotoViewer.tsx`) fills the window. At the top are the way back, the name, the assistant, "Info", "Export" and "Move to trash". Below the photo are the position and arrows, "Add to project", turning and the projects it is in. On a phone, the position and arrows move to the header. The actions are in `ActionBar.tsx` below the photo, each with a word, and the rest is in its menu **More**. The trash opens its photos in the same view, with only "Restore" and "Delete for good".

### People and things

`People.tsx` lists named people, unnamed faces, then animals and things. A tile opens its photos. Keep the full name and photo count in the link name, including [whether the entry is hidden](#hidden-and-archived-items). At 360 and 390 px check three columns at the usual text size and one at 200 %.

If there are no entries yet, offer "Open the settings" when recognition is off or a link "To the library" to name an entry in a photo.

## Shared gallery for visitors

When a visitor clears an empty filter, move keyboard focus to the now-active All control. When a sent selection removes its trigger, return to its visible status (KEY-1, KEY-13). On the owner side, check that a refused request stays visible beside the retry action even when the form is scrolled. Open and close cost details with both Back and Escape. Restore the trigger, scroll position and all entered values (FB-7, LAY-17).

A [gallery link](../../openspec/specs/shared-galleries/spec.md#requirement-first-view-of-a-gallery) opens `visitor/VisitorPage.tsx` without the owner's navigation. After any password check, visitors can see and open a photo without scrolling (PHOTO-12). Try the [visitor example](http://localhost:5173/design-system.html#visitor-gallery).

- **One photo.** Show it once, large and uncropped. A tap opens it. If the photographer asks for a selection, the circle selects it. Leave out filters and group actions.
- **Several photos.** Open the cover like any photo. If it is the first photo, continue the grid with the second. If it comes later, keep the full series in order below it. If a filter hides every photo, offer a direct way back to all photos (FB-12).
- **Context.** Group the title, sender, expiry and optional message beside the photo on a desktop and below it on a phone. Visitors can close and reopen the short instructions.
- **Actions.** When a selection is requested, keep the count with “Send selection” and the download separate. Name the recipient in the confirmation. For delivery, highlight the download. Keep comments and “Done” secondary (BTN-1, BTN-11).

## Views that fill the window

| View | Way out | Controls |
| --- | --- | --- |
| Open photo of the library or the trash, `PhotoViewer.tsx` | Back, top left | Name at the top. Position and arrows below the photo beside the projects, on a phone at the top with the actions below the photo |
| Comparing, `CompareDialog.tsx` | Back, top left | Each photo has its own stars, pick and reject. One set of zoom buttons controls all photos, on the last photo on a desktop and in the header on a phone |
| Slideshow, `Slideshow.tsx` | "Close", among the controls | Bottom centre. During playback they hide after three seconds unless a control has keyboard focus |
| Editor of a collage, `CreationEditor.tsx` | Back, top left | The header shows the title, save state (on a separate line when space is tight), import ring, "Export", assistant and menu in that order. On a phone, "Export…" moves into the menu and the ring stays in the header in both orientations. The panel is on the right, or below the page on an upright phone |
| Similar photos, `SimilarViewer.tsx` | Back, top left | Top: name, position, the mark for the trash. Bottom: the shots of the group |
| Shared gallery for a visitor, `visitor/Viewer.tsx` | Close, top right | Position, sender if entered and "Only the photo" at the top. Arrows at the sides, also on phones. Selection, stars and comments beside the photo, below it on a phone |
| Preview of a film, `FilmPreview.tsx` | "Close", among the controls | Bottom: "Play", position, "Close" |

The way out follows DLG-11: a view that is opened from a grid goes back with an arrow at the top left, which is `.icon-button`, and on a photo also `.icon-button--photo`. What plays by itself ends with "Close" among its controls, as `.btn--photo`. A project is no such view: it keeps its frame, and changes between "Grid" and "Detail" in the header.

In the visitor view, each arrow leads to a neighbour in the current filter (INPUT-1). On a narrow phone the five stars get a row of their own so each keeps at least 44 × 44 px (SPACE-2). A tap, "Only the photo" or F hides the bars, arrows, marks and panel (INPUT-5). Put the focus on the viewer with a visible ring, and keep hidden controls out of reach of taps, Tab and screen readers (KEY-1, KEY-3). Escape brings the controls back before it leaves the photo.

### Draft editor

**SCREEN-12.** A [collage, book or film](../../openspec/specs/drafts/spec.md) keeps the page above its settings on an upright phone and beside them on a wide or low screen. Divide the room left after the notices and header. When there is too little height, allow vertical scrolling before the preview disappears. Keep the two curved arrows for Undo and Redo below the page on a phone. On a wide screen show the words. With more than one page, put Previous page, the page count and Next page together. The count opens **All pages**. Keep the group together if it needs another row.

Keep the outline and corner handles aligned with the actual photo or text at any size. A touch target can extend beyond the item. Where two 44 px grips would overlap, keep one along that edge. An item smaller than 44 px in both directions has one grip at the bottom right. When an item is too small to tap or another item covers its centre, offer **Edit on this page** in the settings. The list uses the names of the photos and the first lines of the texts. **Done** brings back the page settings and returns focus to the preview. Position and size fields are the alternative to dragging (SPACE-2, INPUT-9, KEY-12).

For a draft with photos or videos, **Export…** comes first in the phone menu. On a desktop **Export** follows the import ring (SCREEN-1, FB-5). Check the page overview and export dialog with large text in both orientations. Every page, format and action must remain reachable by touch and keyboard.

## Dialogs

A dialog is `ModalShell.tsx`: title and "×", content that scrolls, and a footer with "Cancel" at the left of the action, or with "Done" alone where it saves by itself (DLG-10). On a phone it is a sheet at the bottom ([Dialog](components.md#dialog)).

- **Settings**, `GeneralSettingsDialog.tsx`: one page with the parts "General", "Account", "AI", "Photos", "Sharing" and "Server", and `SectionNav.tsx` above it, which leads to them. A part consists of sections with a title, one sentence, and the controls. The footer only has "Done", because every change counts at once.
- **Connect a computer or storage** (P3, P8, DLG-9). Show and copy the address the other device can use. On iPhone and iPad this is the chosen server. In a desktop window on `localhost`, use the address under **Settings → Server → Phone and other devices**. If none is available, show the way there before asking for a password. Only the owner changes access. For a server managed outside the app, explain how to reopen Arciva at its network address.
- **Settings of a project**, `ProjectSettingsDialog.tsx`: name, description, client, tags, cover and backup. It saves by itself and says so in the footer, beside "Done". Archiving and deleting are at the left of the footer.
- **Import**, `ImportDialog.tsx`: the title names the destination. Choose a source, review the photos and press "Import". See [Importing photos](#importing-photos) for direct file selection. After that the import has its place in the header (`ImportStatus.tsx`), and `ImportQueueDialog.tsx` has its details.

### Social media image

**SCREEN-11.** In [Social media image](../../openspec/specs/photo-export/spec.md#requirement-social-media-image-on-phones), compare formats with the preview in sight. On a phone, show all five ratios as [segments](components.md#segments). At 360 × 640 and 390 × 844 the preview sits above them. At 844 × 390 it sits beside two columns of settings. Repeat at 743 × 280 with browser and system bars. Keep targets at least 44 px, reduce empty space above and below them and retain both columns. At 200% text give the title room for whole words, including when a hidden assistant control reserves space. A desktop has space for the names and ratios on [option cards](components.md#option-cards).

Check the whole preview, all five ratios, the four colour buttons, the custom colour field and the main action before scrolling. **Fill** hides a background that would be completely covered. **Whole photo** brings back the same colour. Keep the chosen ratio and keyboard focus when the phone turns. With large text and little room, let the title and actions scroll with the controls so they remain reachable at 44 px or more (KEY-1, LAY-14, SPACE-2).

## Logging in

**SCREEN-13.** Keep one card on a picture with the logo at the top left and no navigation. In `AuthGate.tsx`, first ask the [chosen server](../../openspec/specs/accounts/spec.md#requirement-closed-sign-up) whether it already has an account. Keep **Change server** or the way back to the phone library available in the app throughout.

- **Checking.** Show **Welcome to Arciva** and one [status line](components.md#progress) in the card (FB-14). Leave out the form entirely, including the fields a password manager could fill. While offline in a browser, say that the check resumes when the connection returns (FB-18).
- **Failed.** If the server cannot answer, takes too long or gives an incomplete answer, show [what failed](components.md#message) and **Try again** in the card (FB-16). If the phone recognises a different server at the same address, say so and ask the user to check the address. Retry only the check. Ignore late replies from other attempts or servers.
- **Invalid email.** When the server rejects an address the browser accepts, show the error with the field, select its text and preserve the other inputs (FORM-15). Check the correction with the keyboard open.
- **Ready.** Name the action in the heading and use one filled button. **Log in** takes the current password and offers help for a forgotten one. **Create the first account** takes a new password and asks for a setup code only when required. Set the [autocomplete values](components.md#fields) before a password manager sees the form (FORM-3). Focus the email field on a desktop and leave the phone keyboard closed. Reconnecting keeps entries and the second factor step in place.
