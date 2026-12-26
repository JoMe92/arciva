# Components

Three kinds, in this order of preference:

1. **React components** in `frontend/src/`, named like `ModalShell.tsx`.
2. **Classes** in [components.css](../../frontend/src/design-system/components.css), named like `.btn`. Tailwind classes such as `w-full` can change them.
3. **Recipes**: a few Tailwind classes, for what is used rarely.

All of them have a visible focus, a pressed state and a disabled state. Keep these when you extend them.

## Which one?

| The user should … | Element |
| --- | --- |
| do something | [Button](#button) |
| do one of many things | [Menu](#menu) |
| do something with chosen photos | [Action bar](#action-bar) |
| start one of 2 to 5 things that need an explanation | [Action list](#action-list) |
| choose 1 of 2 to 4 | [Segments](#segments) |
| choose 1 of 3 to 6 that need an explanation | [Option cards](#option-cards) |
| choose 1 of many | [Selection list](#fields) |
| see and remove what narrows a list | [Active filters](#active-filters) |
| choose any of several | [Chips](#chip), or [checkboxes](#checkbox-and-switch) in a form |
| turn on something that works at once | [Switch](#checkbox-and-switch) |
| set a value on a scale | [Slider](#slider) |
| write | [Field](#fields) |
| go somewhere else | [Navigation](#navigation), or a link. Never a button that looks like an action |
| answer or fill in before it goes on | [Dialog](#dialog) |
| go to a date in a long list | [Date handle](#date-handle) |
| know what happened and decide about it later | [News above the page](#news-above-the-page) |

## Button

`.btn` with exactly one role:

| Class | For |
| --- | --- |
| `.btn--primary` | The main action, at most one per view |
| `.btn--secondary` | Everything else, and "Cancel" |
| `.btn--plain` | Quiet actions in a bar or list: "Select all", "Reset" |
| `.btn--danger` | The last step of deleting for good, only in a dialog |
| `.btn--danger-plain` | Deleting that can be undone, or that opens a dialog |
| `.btn--ai` | Take over a suggestion of the AI |
| `.btn--photo` | On top of a photo |

`.btn--compact` makes it 36 px high for a mouse. On touch screens it stays 44 px.

```html
<button type="button" class="btn btn--primary">Create project</button>
<button type="button" class="btn btn--secondary btn--compact">Filters</button>
```

- The style shows what is important, not the size. Buttons side by side are equally high.
- Something destructive is never `.btn--primary`.
- The label is a verb: "Create project", "Restore". Not "OK" or "Yes".
- While it works, the button is disabled and says so: "Creating…".
- A button that cannot be used says why in its `title`, or in a line beside it.
- Always set `type="button"`, or it submits the form.
- Never put a button together from single classes. A button of a group that is chosen has `aria-pressed` and `border-text bg-surface-muted`.
- Labels keep their verb, also when there is little room: "Turn left", not "Left".

**Icon button:** `.icon-button`, 44 px and round, with a 20 px icon, an `aria-label` and a `title`. In a header for the mouse, `.wide-bar` makes all of them 36 px, as high as the other buttons there.

**Filters:** the button always has `FilterIcon` and, where there is room, the word "Filters".

**Link:** what opens a page is an `<a>` or `Link`, also if it looks like a button.

## Fields

`.field` for `input`, `select` and `textarea`, with `.field-label`, `.field-hint` and `.field-error`. `.field--search` is the pill for searching.

```html
<label class="field-label">
  Long edge
  <input class="field" aria-invalid="true" aria-describedby="edge-error" />
</label>
<p id="edge-error" class="field-error">Enter a number from 256 to 8000.</p>
```

- Every field has a visible label above it. The placeholder is only an example. A search field may have an `aria-label` instead.
- The error is below the field and says what to do. The field has `aria-invalid`, and after submitting it gets the focus.
- Set `type`, `autocomplete` and `enterkeyhint`, so that the phone shows the right keyboard.
- Use the `select` of the browser. On a phone it is better than anything of our own.

## Segments

`SegmentedChoice.tsx` for settings: 2 to 4 choices with short names of similar length, one is always chosen. For more, use a selection list.

To switch a view in a bar ("Grid", "List"), segments are quieter: `Segmented` in `ImageHubBrowser.tsx`, where the chosen one has the ground `--surface-muted`.

## Tabs

Tabs change what a panel shows ("Info", "Edit"), segments change how it is shown. `Tabs.tsx` takes at most six with one word each, brings the arrow keys, and marks a tab with changes by a dot (`changed`).

## Chip

`.chip` turns a tag or a filter on and off. It is a `button` with `aria-pressed`, which also gives it the chosen look. Chips wrap into more rows, with 8 px between them. A chip never starts an action; that is a compact button.

## Active filters

`ActiveFilters.tsx` stands above every list that can be filtered, as long as a filter leaves something out. It says how many entries are left, removes single filters and has "Clear all".

- It is one line on a phone, and the filters scroll sideways.
- It is not needed while an open panel in the page shows the same filters.
- The button that opens the filters has the border `--primary`, the ground `--surface-muted` and the number of filters.
- A phone on its side has no height for it. There, `ClearFiltersButton` is next to that button.

## Checkbox and switch

- **Checkbox** (`accent-primary`) in forms: it counts when the form is sent.
- **Switch** (`.switch` on `input` with `type="checkbox"` and `role="switch"`) in settings: it works at once. It is at the right end of its row.

The whole row is the `label` and at least 44 px high. The label names what is on, not the state: "Reachable in this network", not "Network is off".

## Option cards

For one choice that needs a second line, for example the purpose in `ExportDialog.tsx`. A `fieldset` with a `legend`; every card is a `label` around a radio button, `rounded-card border border-border`, chosen with `has-checked:border-primary has-checked:bg-surface-subtle`.

They only choose, and nothing opens. What starts something at once is an [action list](#action-list).

## Action list

`ActionList.tsx`, with `.action-list` and `.action-row`: rows with an icon, a title, a second line and an arrow, such as the ways to import photos in `ImportDialog.tsx`. Each row is a button that opens something at once.

- One below the other on every screen, so that two, three or four of them leave no gap.
- No row looks chosen: under the pointer it only gets `--surface-hover`, and the focus ring lies inside.
- For one main action and "Cancel", use buttons.

## Drop area

`.drop-area` shows where files can be dropped: a dashed line in `--text-muted`, an icon and a sentence. While files are held above it, it has `data-over`, which fills it, and says what happens: "Drop to add the photos". It is only there with a mouse, and never the only way.

## Slider

`SliderControl` in `QuickFixSlider.tsx` for edits. The label is on the left and the value on the right. Values with a middle start there. A changed value is bold and resets with a click on it; a double click on the slider does the same.

- The photo changes while the slider moves, but only the end is one step for undo.
- Give the value a unit where there is one, through `format`.
- On touch screens the area is 44 px high; the panel has the class `.touch-panel`.

## Color wheel and swatch

`ColorWheel.tsx`, with `.color-wheel` and `.color-wheel__mark`: the direction is the hue, the distance from the middle the saturation. It is hidden from screen readers, because the sliders for hue and saturation below it do the same.

`.color-swatch` is a round button of 44 px that shows a colour. The chosen one of a group has `aria-pressed="true"` and a ring. Name every swatch with an `aria-label`.

## Menu

`OverflowMenu.tsx`, with three dots or a button with a text. It brings the arrow keys, Escape, and the return of the focus.

- The most frequent entries come first, related ones form a group (`separated`), deleting is in the last group with actions on the photo.
- An entry that cannot be used now is left out. The [specification](../../openspec/specs/adaptive-layout/spec.md) demands this, although Apple shows it disabled.
- An entry that opens a dialog to enter more ends with "…".
- Something that is on or off is an entry with `checked`.
- An entry with a key names it in `shortcut`, but only if the key works at this moment.
- No menus in menus. With more than about 12 entries, look for a better place. A project has three: **Share** in the header makes something out of the photos, **Actions** beside the number of selected photos changes them, and **⋮** has the project and the application. `shareItems` and `photoItems` have the entries of the first two, also for phones.

`ContextMenu.tsx` is the menu of a right-click, with the same entries (`MenuEntries.tsx`) in lower rows:

- **Never the only way:** whatever is in it is also in a bar, a menu or a dialog that can be seen.
- It is for the whole selection if the photo is part of it, and its `title` says so: "3 photos".
- `menuPlace` decides whether the browser keeps its own menu: in fields, on selected text, and with Shift.
- What is chosen by its look, such as stars, is a row in `top`: `CullingRows.tsx`, with `data-menu-row` for the arrow keys.
- As it has everything for a photo, it may have more than 12 entries. Groups keep it readable.
- What has no menu of its own gets the one of the page: `AppMenu.tsx`. Pages add their actions with `usePageMenu`.

## Navigation

`AppHeader` and `BottomNav` in `AppNav.tsx`; inside a project `MobileNav` in `MobileComponents.tsx`.

- 3 to 5 places, always the same, each with icon and word. They change the place and never do anything else.
- The current one has `aria-current="page"`, the ground `--surface-muted` and `--text`: `.nav-link`.
- Pages below a place are a second row under the header on a desktop, always all of them and in the same order (`libraryPages.ts`). On a phone they are in the menu.
- Parts of a long dialog: `SectionNav.tsx`, above the content that scrolls.
- Desktop: in the header. Phone: at the bottom. Phone on its side: on the left.

## Header

One line, on a desktop with the pages of the library as a second one: back or logo on the left, then the title, actions on the right. On a phone at most two or three round buttons, everything else is in the menu, which is always last. The title names the page or the project, not the app, and is never cut to a few letters: if there is little room, buttons lose their words first (`useNarrowPage`, `usePageFrom`). Where there is room, each has its word, except the menu.

## Action bar

`ActionBar.tsx` takes the place of the navigation while photos are chosen on a phone. 3 to 5 actions with icon and short name, deleting is last. The full name is the `aria-label`. Everything else gets `more` and is in the menu **More**, before deleting. On a desktop, the actions of the library are above the photos by the same rule, with icon and full name: at most five and **More**.

## Selection

`SelectMark.tsx` has the circle that says whether a photo is selected, white with `--primary` and a check mark. `SelectButton` is the same circle as a button for wide screens, where a click on the photo does something else: it appears below the mouse, and always for selected photos and on touch screens. Selected tiles also have a frame in `--primary`.

## Dialog

| Component | For |
| --- | --- |
| `ModalShell.tsx` | A task with buttons at the end: create, export, confirm |
| `OverlayDialog` in `Common.tsx` | Something to look up or change without "Save": filters, shortcuts. Can be a popover at its button |

Both are a sheet at the bottom on a phone. [When to use a dialog](patterns.md#dialogs) is a pattern.

- The header has the title and "×". The footer has "Cancel" on the left and the action on its right.
- Escape and "×" close it, unless it is busy (`closeDisabled`). The focus goes in and back to the button that opened it.
- A dialog with several views, such as `ImportDialog.tsx`, has `steady`: the same room for each of them, so that it does not jump.
- Forms use `formId`, so that Enter sends them.
- Confirming needs only a sentence and two buttons. To delete a project, its name is typed.

## Notice

`NoticeBar.tsx`: one sentence at the bottom about what just happened, usually with "Undo". It leaves after 6 seconds, or 12 with an action, and waits while the pointer or the focus is on it. A failure (`failed`) has a sign in front, stays until it is closed, and offers "Try again" if that can help. Undoing the step with `Ctrl+Z` closes it as well. It never holds the only way to something important.

## News above the page

`PageNotice` in `PageNotices.tsx`: something that waits for an answer, such as a login from a new device or damaged photos. It says what happened, offers one or two actions, and can always be closed, also by those who are not sure yet. It takes its height from the page and never covers anything. On a phone, only the first one is shown, and the next follows when it is closed. `App.tsx` has the only `PageNotices`; put new ones there, and show them only on the pages they are about.

## State of saving

`SaveStatus.tsx`, in the header: "Saving…", then "Saved", in a fixed width so that nothing moves. If changes wait because of an error, it becomes a red button with the number of photos and "Try again". On a phone (`compact`) only that button is shown.

Changes of photos go through `shared/saving/outbox.ts`, which keeps them on the device until the server has them. Do not send them with a request of your own, and say "done" only after `sendNow()`.

## Message

`.message` stays where it belongs: in a form, dialog or panel. `.message--danger`, `.message--warning` and `.message--success` change the colours. An error has `role="alert"`, news has `role="status"`. The text itself says what kind it is, not only the colour.

## Progress

- **Known length:** a bar, 6 px high, with the numbers in words: "12 of 40 photos". `progress` without any class, or a `div` with `role="progressbar"` and its values.
- **Unknown length:** a word with `role="status"`: "Loading photos…". The assistant uses `.agent-thinking`. If it can take longer than some seconds, add a number that rises, such as the files found so far, and a `div` with `.progress-unknown` and `role="progressbar"`: see `ReadingFiles.tsx`. With reduced motion, it has stripes over the whole length, as a part that stands still looks like "half done".
- **Work that fills an empty page or dialog:** `ProgressState.tsx`, for both kinds. From top to bottom: icon, what happens (`text-headline`), the bar, the numbers in one line below it (`text-caption`), what comes next (`text-body`), and at most one button. `ImportProgress.tsx` and `ReadingFiles.tsx` use it.
- **Content that arrives:** grey shapes of the same size, such as `ProjectTileSkeleton` in `ProjectTile.tsx` and `PhotoGridSkeleton` in `LoadingPhotos.tsx`.
- **Part of a list:** `LoadingNotice` in `LoadingPhotos.tsx` says how much is there, and numbers that can still grow end with "so far".
- There is no spinner.

`ImportStatus.tsx` shows a long task on every page, so that the user can go on. `AnalysisStatus.tsx` does the same for the AI, once the photos themselves are ready. Both use `ProgressButton.tsx` in the header, and only one of them is there at a time. `ImportQueueDialog.tsx` has all details of an import, and `ImportProgress.tsx` takes the place of an empty page while its first photos are on their way.

## Empty page

`EmptyState.tsx`: icon, title, one sentence what the page is for, and the first step. No search and no filters. When filters hide everything, `NoResults` in `Common.tsx` offers to reset them. While a [search by meaning](../user-guide/suggestions.md#search-by-meaning) runs or after it failed, `MeaningSearchState.tsx` takes the place of the photos.

## Badge

`.badge` for a number or a short fact, `.badge--photo` on a photo (RAW), `.badge--ai` for a suggestion. `.badge--news` for what has arrived and nobody has looked at. A badge cannot be clicked. A dot without a number only says that there is news, and the button says it in its `aria-label`.

## Sign of a state

`StateSign.tsx` for something that is watched, such as a computer that helps: a word with a small mark in front of it. The tone says how much it asks for: `good` is a green circle, `quiet` a hollow one, and `warning` a yellow diamond. The marks differ in shape, and the word alone is enough. Next to a warning stands a sentence that says what helps.

## Map of devices

`DeviceMap.tsx`, with `.device-map`: up to three cards with a line between them, for how parts work together. Beside each other on a desktop, below each other on a phone. It is a list for screen readers. It only shows; what can be changed is below it.

## Key

`.kbd` shows a key in the list of shortcuts: `<kbd class="kbd">`. Beside an entry of a menu, the key is plain text.

## Cards and tiles

- **Project:** `ProjectTile.tsx`. A tap anywhere opens it, the menu is a button of its own.
- **Photo:** `AssetTile.tsx`. The photo fills the tile. At the top left is the type, at the bottom left the rating, at the top right the mark for choosing.
- **Photo that could not be read:** `BrokenPhoto.tsx` takes the place of the picture, with a sign and words. Never an empty area: it looks as if the photo were still loading.
- **Card:** recipe `rounded-card border border-border bg-surface p-4`. No shadow, no card in a card.

## Lists and data

- **Row:** at least 44 px high, title in `text-body font-semibold`, below it `text-caption text-text-muted`. The whole row can be tapped, and gets `--surface-hover`.
- **Tree:** `FolderTree.tsx` for folders in folders. The arrow opens a folder, its name shows the photos. Each level is 16 px further in.
- **Name and value:** `KeyDataGrid.tsx`.
- **Table:** a real `table` with `th`, only on wide screens. On a phone the rows become a list.

## Date handle

`TimelineHandle.tsx` is a pill at the edge of a list that is sorted by date and longer than three screens. It names the date of the photos on the screen, and can be dragged to any other date. `ScrollTimeline.tsx` connects it to the element that scrolls.

- **Look:** `rounded-full border border-border bg-surface shadow-raised`, 36 px high in a touch area of 44 px. The date is `text-footnote font-semibold tabular-nums`, followed by `UpDownIcon.tsx` in `--text-muted`. It has the ground `--surface-hover` under the pointer and while it is dragged.
- **Place:** 8 px beside the scrollbar, never on it, because the scrollbar is dragged as well. On a phone that is 8 px from the edge.
- **Date:** as short as the title above the list allows. `dateScale.ts` chooses the unit below what all photos of the list share: month and year, the month, weekday and day, or the time. Nothing else stands in the pill.
- **Behaviour:** it appears while the list scrolls and stays for 1.5 seconds. It follows the finger without delay.
- **Keyboard and screen readers:** a `role="slider"` with the arrow keys, Page Up, Page Down, Home and End. The focus shows it, with the ring around the pill. Its `aria-valuetext` is the complete date, because a screen reader does not see the title beside it.

## Panel

`PanelSection.tsx`: a section that opens and closes, separated by a line, for the panels beside a photo. The button has `aria-expanded`. In dialogs, `details` with `rounded-card` does the same; `summary` gets its arrow by itself. Use it for what is needed rarely.

## Stack of layers

`LayersTool.tsx`, pinned above the tools of the edit panel. A header with the actions that always work, the opacity of the chosen layer, the list, and below it the tools for its mask (`MaskTools.tsx`).

- A click only chooses. What brings the user back to the whole photo is a row of its own.
- A row is sorted by its handle, with the arrow keys on it, or in its menu. Its name is changed with a double click or in the menu.
- What cannot change a layer stays in its place in gray and says why (`wholePhotoOnly` of `QuickFixGroup`). What can has an edge in `--primary`.

## Assistant

`AgentPanel.tsx`, on every page. Below 1024 px it is a sheet at the bottom, above it a column on the right that `ResizeHandle.tsx` makes up to half of the screen wide. From 1280 px on, the page makes room for it. On every screen it can fill the whole screen, where it is a dialog and its content is at most 48 rem wide (`.agent-column`).

- `agentSize.ts` keeps the width and gives it to the styles. What is fixed to the screen but belongs to the page has the class `.beside-agent`.
- A page has to work in half of a screen of 1280 px. `useRoomBesideAgent` tells the width that is left, and `useNarrowPage` when a header has to show icons instead of names.

## Controls on photos

- `ZoomControls.tsx` at the bottom right, `CompareButton.tsx` at the top right, on `--photo-control`.
- `VideoPlayer.tsx` takes the place of the photo for videos, with the controls of the browser. If it does not know the format, it offers the download.
- `PhotoTonesPanel.tsx` at the bottom left, on a phone at the top left: the histogram.
- `StackBadge` in `Views.tsx`: the number of photos in a stack. In a grid it is a button of full touch size, in the film strip only a sign.
- `SplitView.tsx`: the line between before and after.
- `Stage.tsx` in `features/creations`: a page with photos and texts that can be moved, with round handles at the corners of the chosen one, and thin lines in `--primary` where it snaps.
- `Slideshow.tsx`: photos on the whole screen. Its controls disappear when nothing is touched.
- `CullingBar` in `MobileComponents.tsx` below the photo: stars, pick, reject, colour label. The same order everywhere.
- `ColorSwatch` in `Common.tsx`: every colour has its name as `aria-label` and `title`.

## Map

`useMap.ts` draws a map, `PlacesMap.tsx` shows photos on it, and `PlacePicker.tsx` lets people choose a place, marked with `.photo-map-pin`. They use [Leaflet](https://leafletjs.com). `.photo-map`, `.photo-map-marker` and `.photo-map-town` in `components.css` give it the colours of both themes. The land comes from [Natural Earth](https://www.naturalearthdata.com), which is public domain; `tools/world_map/build.py` builds it.

## Logo

`StoneTrailLogo.tsx` and `StoneTrailIcon.tsx`: three pebbles in a ring. It is not a button, and keeps its colours.
