# Components

Which element for which purpose, and how it is built. Every rule here has a number in [Rules](rules.md).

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
| delete something for good | A [dialog](#dialog) that asks, with `.btn--danger`. In a panel: `DeleteQuestion.tsx` |
| leave a dialog that saves itself | "Done" alone, in the [dialog](#dialog) |
| leave a view that fills the window | The arrow at the top left, or "Close" where it plays: [Dialog](#dialog) |
| answer [news above the page](#news-above-the-page) | `.btn--secondary`, never filled |
| do something with chosen photos | [Action bar](#action-bar), on a page without a mode for selecting [`SelectedPhotos.tsx`](#selection) |
| start one of 2 to 5 things that need an explanation | [Action list](#action-list) |
| choose 1 of 2 to 4 with short names | [Segments](#segments) |
| choose 1 of 3 to 6 that need a second line, or have long names | [Option cards](#option-cards) |
| choose 1 of 5 or more short values | [Selection list](#fields) |
| see and remove what narrows a list | [Active filters](#active-filters) |
| choose any of several | [Chips](#chip), or [checkboxes](#checkbox-and-switch) in a form |
| turn on something that counts when the dialog is sent | [Checkbox](#checkbox-and-switch) |
| turn on something that works at once | [Switch](#checkbox-and-switch) |
| turn on something that takes steps | A [button](#checkbox-and-switch) with its [state](#sign-of-a-state) beside it |
| set a value on a scale | [Slider](#slider) |
| write | [Field](#fields), built with `Field.tsx` |
| read more about it | [Link to the guide](#link-to-the-guide) |
| run a command in a terminal | [Command](#command) |
| go somewhere else | [Navigation](#navigation), or a link. Never a button that looks like an action |
| answer or fill in before it goes on | [Dialog](#dialog) |
| go to a date in a long list | [Date handle](#date-handle) |
| know what happened and decide about it later | [News above the page](#news-above-the-page) |
| see more about what a button in the header shows | [Popover](#popover) |
| find the parts of a page, dialog or card | [Section](#section), and [jump marks](#navigation) above many of them |
| see things of one kind, and act on one of them | [List](#lists-and-data) |
| open what is needed rarely | [Disclosure](#panel) |
| know whether something is on, off, connected or waiting | [Sign of a state](#sign-of-a-state) |
| read a short fact about a row, a tile or a photo | [Badge](#badge) |
| wait for work of known length | `<progress>` with the numbers below it: [Progress](#progress) |
| wait for work of unknown length | A word with "…", or `.progress-unknown`: [Progress](#progress) |
| wait for work at one place, such as a part of a photo | `WorkMessage.tsx` beside that place: [Progress](#progress) |
| wait for a page or a list | Grey shapes of the content, or `Loading.tsx`: [Progress](#progress) |
| know that content could not be loaded | `LoadFailed.tsx`: [Message](#message) |
| know that content waits for the network | `NoConnection.tsx`, which `Loading.tsx` shows by itself: [Progress](#progress) |
| know what an empty page is for | `EmptyState.tsx`: [Empty page](#empty-page) |
| get photos back that the filters hide | `NoResults.tsx`: [Empty page](#empty-page) |

## Button

[Choose by result](controls.md#decide-from-the-result) before choosing the style. A command, a stored value and details that open in place have different behaviours.

`.btn` with exactly one role:

| Class | For |
| --- | --- |
| `.btn--primary` | The one main action of a page or of a dialog, at most one per view |
| `.btn--secondary` | The action of a section, a card or a panel, also if it is the most important one there. "Cancel" and "Done" |
| `.btn--plain` | Quiet actions: "Select all", "Reset", "Clear filters", "Show more" |
| `.btn--danger` | The last step of deleting for good, only in the footer of a dialog |
| `.btn--danger-plain` | The first step of deleting, which opens a dialog or a question, and moving to the trash |
| `.btn--ai` | Take over a suggestion of the AI |
| `.btn--photo` | On top of a photo |

`.btn--compact` makes it 36 px high for a mouse. On touch screens it stays 44 px.

The icon in a button never shrinks: with large text, the word gets less room and not the icon. Two or four buttons beside each other in a panel are in `.button-pairs`, which puts them below each other as soon as one gets narrower than 8.25 rem, so that every word stays inside of its button.

```html
<button type="button" class="btn btn--primary">Create project</button>
<button type="button" class="btn btn--secondary btn--compact">Filters</button>
```

- The style shows what is important, not the size. Buttons side by side are equally high.
- Something destructive is never `.btn--primary`, and "Move to trash" is never filled.
- Only a page and a dialog have a main action. In a section of the settings, a card, a panel or the assistant, every action is `.btn--secondary`: otherwise a view with three sections would have three main actions.
- In [news above the page](#news-above-the-page), the answer is `.btn--secondary` and a second choice is `.btn--plain`. Neither is filled, because the page below has its main action.
- What empties the filters of a list is `.btn--plain`: "Clear all" in the bar of the [active filters](#active-filters), as the specifications name it, and "Clear filters" where nothing is found.
- The label is a verb: "Create project", "Restore". Not "OK" or "Yes".
- While it works, the button is disabled and says so: "Creating…".
- A button that cannot be used says why in its `title`, or in a line beside it.
- Always set `type="button"`, or it submits the form.
- Never put a button together from single classes. For a toggle, set `aria-pressed`. Secondary, plain and ordinary icon buttons get their muted background and heavier inner edge from that state. Leave the focus outline independent (BTN-9).
- Labels keep their verb, also when there is little room: "Turn left", not "Left".
- The action of a [section](#section), a card or a panel is `.btn--secondary`, also if it is the most important one there: only the main action of the page or the dialog is filled. In a section, deleting is `.btn--danger-plain`, after a `.message--warning` that asks, with "Keep" on its left.
- A form in a section has the order of a dialog: "Cancel" on the left, the action on its right.
- A button that opens a form or a dialog to enter more ends with "…". Direct actions in a bar can keep their short labels, such as "Export" and, on a phone, "Add" with the full name "Add to project". See [Menu](#menu) (MENU-3).

**Copy:** `CopyButton.tsx` copies a text that is shown, and says "Copied." beside the button. Where the browser does not allow the clipboard, it selects the text and says so. The label is "Copy", or names what is copied if there is more: "Copy command".

**Icon button:** `.icon-button`, 44 px and round, with a 20 px icon, an `aria-label` and a `title`. In a header for the mouse, `.wide-bar` makes all of them 36 px, as high as the other buttons there. On a photo or on the dark ground around it, add `.icon-button--photo`, which has the colours of `.btn--photo`. The "×" of a notice or of news has `.icon-button--plain`, without a border. A button without words is never a `.btn` with its width taken away.

The assistant uses `.icon-button--send` and `.icon-button--stop` on the same `.icon-button` in the input. The arrow for sending changes to a square for stopping. Both keep the same size (BTN-2).

**Filters:** the button always has `FilterIcon` and, where there is room, the word "Filters". Mark a `.btn--secondary` with `data-active` while filters apply. `aria-expanded` says whether the dialog is open. `FilterDialog.tsx` keeps the controls for clearing criteria and returning to the results together. The number of matches stays in view, also on [short screens](screens.md#search-filters-and-thumbnail-size).

**Link:** what opens a page is an `<a>` or `Link`, also if it looks like a button.

### Tool button

`.tool-button`: an icon with its name below, for tools that stand side by side, with `aria-pressed` for the chosen one. The name is always there, not only below the mouse: on a phone there is no mouse, and an icon alone has to be guessed. At least 44 px high.

## Fields

`Field.tsx` for everything that is written or chosen from a selection list. From top to bottom: the label, the control, a hint, an error. It sets `.field-label`, `.field`, `.field-hint` and `.field-error`, and connects them for screen readers with `aria-describedby` and `aria-invalid`.

```tsx
<Field label={t('Long edge')} hint={t('In pixels.')} error={error}>
  {(field) => <input {...field} inputMode="numeric" />}
</Field>
```

- Put a visible label above each field, with the search exception below. A placeholder can give an example. It cannot replace the accessible name.
- In dialogs and sheets, spread `{...field}` on the input, text area or selection list. Its corners come from `.field` and [`--radius-card`](foundations.md#shapes) (SHAPE-1). Leave the radius alone when adding classes for layout.
- An error below a field says what to correct. This includes an answer from the server that identifies one field, such as a wrong current password. Focus that field once the message is connected, keep all entries and clear the error when that value changes (FORM-2, FORM-15, SAVE-3). Translate known replies where they reach the interface (WORD-2). When no Arciva answers, for example, keep the server address and focus its field.
- If the error concerns the whole form or cannot be tied to a field in it, show it once in a `.message--danger` with `role="alert"`, just above the buttons.
- **Searching** is `.field field--search`, a pill. It may have an `aria-label` instead of a label. Its placeholder fits into the field at the usual text size, with a shorter one on a phone if needed. What still does not fit ends with an ellipsis.
- Set `type`, `autocomplete` and `enterkeyhint`, so that the phone shows the right keyboard.
- For 5 or more short values, use the `select` of the browser. On a phone it is better than anything of our own. Fewer are [segments](#segments), which show all of them without a click. The five aspect ratios for a social media image need to stay in sight together on a phone (FORM-5).
- In a bar or a panel for the mouse, such as the filters of a project, a field has `.field--compact`: 36 px high, and 44 px on a touch screen. In dialogs and settings, fields keep their full height.

## Link to the guide

`HelpLink.tsx` leads to a page of the guide. The addresses are in `GUIDES` in `shared/help.ts` and nowhere else, so that a page that moves is changed in one place. In a sentence it is underlined; where it stands alone, such as in news above the page, it is a `button`. It opens beside Arciva and does not tell the website where Arciva runs. What somebody has to know to go on stands on the page itself, not behind the link.

## Command

`CommandToCopy.tsx` shows a command as it is, in a box, and **Copy command** below it. Only the command is copied, without the text around it. Where the browser offers no clipboard, because the page has no HTTPS, it selects the command and says so. Above it stands where to run it.

## Segments

`SegmentedChoice.tsx` in settings, dialogs and panels: 2 to 4 choices with short names of similar length, one is always chosen. For more, use a selection list, and for long names [option cards](#option-cards). With `wraps`, names that do not fit beside each other, as with large text, continue in a second line. A choice between pictures, such as films and camera profiles, is a radio group of buttons with `chooseWithArrows` and `tabStops` from `choiceKeys.ts`: one stop for Tab, and the arrow keys choose (KEY-1).

The five ratios of a [social media image](screens.md#social-media-image) are an exception to the usual limit of four. Use `wraps` so they stay visible together on a phone and can take another line as the letters grow (SCREEN-11, FORM-5).

- With `labelled`, its label stands above it like that of a field. Leave it out only where a title directly above says the same.
- With `disabled`, nothing can be chosen while something runs. An option can be `disabled` on its own; a `.field-hint` below then says why.
- With `changed`, an option has a dot: something in it differs from its start (P6).
- With `onPhoto`, it has the colours of `.btn--photo`, for the controls of a slideshow.
- The same choice has the same names in the same order: whether a photo is cut is always "Whole photo", "Fill".

To switch a view in a bar ("Grid", "List"), use `ViewSegments.tsx`. The group is 36 px high for a mouse. On a touch screen each button, even "All", has its own area of at least 44 × 44 px (SPACE-2). Draw the edge inside the row so the full height takes taps. In a narrow panel the buttons wrap as whole words. In a strip that scrolls, such as the source in the library, keep them on one line.

Both use `.segments` and `.segment` (FORM-5). In a form the checked radio button marks its label. In a bar the button has `aria-pressed="true"`. In both, the chosen segment has `--text` on `--surface-muted` with an inner edge in `--primary`. The edge takes up no space. The focus ring in `--focus` is outside, so that the choice stays clear when the keyboard reaches another button (KEY-3). On a photo the light and dark colours of the segment switch places instead.

## Tabs

Tabs change what a panel shows ("Info", "Edit"), segments change how it is shown. `Tabs.tsx` takes at most six with one word each, brings the arrow keys, Home and End, which then do not open another photo, and marks a tab with changes by a dot (`changed`).

- The tab with `aria-selected="true"` stands on `--surface` above the bar in `--surface-muted`. Its `aria-controls` names the panel (FORM-6).
- With `icon`, a symbol stands above the word, which is smaller then. So up to eight fit, as in the bar of the edit panel. Either all tabs of a bar have one, or none.
- On a touch screen give each tab and each tool below it at least 44 × 44 px, including short names such as "HSL" (SPACE-2). At 390 px with the usual text size all seven parts of Edit fit without swiping.
- Tabs stay at the same place when another one is chosen. A narrow strip scrolls sideways to the selected tab without moving the page when it opens or changes size. In a sheet, which stands at the bottom, they would move with its height: there, `OverlayDialog` gets `steady` and has its full height at once.
- A bar that does not fit scrolls sideways and fades out on the side where it goes on: `.scrolls-on` with the hook `useScrollEdges`. The row of tools on a phone and the pages of the library use it as well.

## Chip

`.chip` turns a tag or a filter on and off. It is a `button` with `aria-pressed`, which also gives it the chosen look. Chips wrap into more rows, with 8 px between them. Where the room is low and something important follows, as above the looks, they are in one row that scrolls, with `useScrollEdges` and `.scrolls-on`. In a filter, a rating is a row of chips and a color a row of `.color-swatch`; in the bar of the library, which has no room for them, both are a `select`. A chip never starts an action; that is a compact button, `btn btn--secondary btn--compact`, such as a town that was found or a saved version.

## Active filters

`ActiveFilters.tsx` stands above every list that can be filtered, as long as a filter leaves something out. It says how many entries are left, removes single filters and has "Clear all". What can be done with these filters stands beside it, as "Save as album…" in the library, not in a row of its own. Where a row above the photos is there anyway, as on a wide screen in the library, it stands in that row (`inRow`), so that the photos stay where they are.

- On a phone, keep the count and "Clear all" in view while the individual filters scroll sideways. Use `useScrollEdges` and `.scrolls-on` to show where the list continues. Below 22 rem, let the count use the full width above the filters. In less than 17 rem of available width, show **All ×** for "Clear all" with the same accessible name. The word distinguishes it from the cross on a single filter. The **×** inside a filter removes only that filter.
- It is not needed while an open panel in the page shows the same filters.
- The button that opens the filters has the border `--primary`, the ground `--surface-muted` and the number of filters.
- In the library and the workspace a phone on its side has no height for the row. There, `ClearFiltersButton` stands in the toolbar.

**Focus after removal (KEY-13).** Give `triggerRef` the visible button that opens the filters. After the row shrinks, move focus to the next filter, or to the previous one at the end. That way the browser scrolls the focused filter into view in its new position. Removing the last filter, choosing "Clear all" or choosing "Clear filters" when [nothing matches](#empty-page) returns focus to "Filters". That button stays in the page and keeps the on-screen keyboard closed. Move focus only on these actions. Typing, loading results and changing a filter inside its panel leave focus where it is.

## Checkbox and switch

- **Checkbox** (`accent-primary`, in its one size) in forms: it counts when the form is sent, also if a preview already shows what it does.
- **Switch** in settings, cards and panels: it works at once and without another step. `SwitchRow.tsx` is the only way to build one: the label on the left, `.switch` at the right end of the section, and what it means as a second line below the label. An error stands below the row as `.field-error`.
- **Switch in a menu:** the entry is what turns on, and `.switch` with `.switch--on` only shows it.
- **Button instead of a switch:** if turning on takes steps, such as a password or a sign-in, it is a button with verb and object, "Turn on second factor…", and `StateSign.tsx` beside it says "On" or "Off".
- **Required by the server (FORM-12, FORM-18).** Keep the state visible and explain the requirement in place of an action the server would refuse. For a required second factor, offer setup while it is off. Once it is on, show “On” and “This server requires a second factor.”

The whole row is the `label` and at least 44 px high, so a tap on the second line counts as well. The label names what is on, not the state: "Reachable in this network", not "Network is off". The second line is the description of the switch for screen readers, not a part of its name.

## Option cards

For one choice of 3 to 6 that needs a second line, for example the purpose in `ExportDialog.tsx`, or whose names are too long for segments. A question with two answers that each need a sentence, such as what happens to the photos of a deleted project, has the same form. The same kind of choice has the same form everywhere. The gallery shows the three forms side by side, under "One of several". `OptionCards.tsx` builds them: a `fieldset` with a `legend`; every card is a `label` around a radio button, `rounded-card border border-border`, chosen with `has-checked:border-primary has-checked:bg-surface-subtle`, with a title and a second line. A button that belongs to one choice, such as "Sign in", is `side` of its card. With `dense`, two stand beside each other, for titles of one word in a narrow column. Radio buttons with a second line and without a card are not a form of their own.

They only choose, and nothing opens. What starts something at once is an [action list](#action-list).

Choosing a checked radio button again changes nothing. If the chosen option needs another step, put a button with that action beside the explanation (FORM-9, SAVE-6, WORD-1). For example, when a home network is selected but has no address, "Allow access on this network" lets the owner decide whether to open Arciva here.

## Action list

`ActionList.tsx`, with `.action-list` and `.action-row`: rows with an icon, a title, a second line and an arrow, such as the ways to import photos in `ImportDialog.tsx`. Each row is a button that opens something at once.

- One below the other on every screen, so that two, three or four of them leave no gap.
- No row looks chosen: under the pointer it only gets `--surface-hover`, and the focus ring lies inside.
- For one main action and "Cancel", use buttons.

With `tiles`, more than five of them stand in two columns without an arrow, such as the ways to begin a layer in `NewLayer.tsx`.

## Drop area

`.drop-area` shows where files can be dropped: a dashed line in `--text-muted`, an icon and a sentence. While files are held above it, it has `data-over`, which fills it, and says what happens: "Drop to add the photos". It is only there with a mouse, and never the only way.

## Slider

`SliderControl` in `QuickFixSlider.tsx` for every value on a scale: edits, the margin of a print, the volume of music. No other element has an `input` of the type `range`. The label is on the left and the value on the right. Values with a middle start there. A click on the value makes it a field for a number. A changed value is bold, with a button beside it that resets it; a double click on the slider does the same. With Shift, an arrow key moves ten steps, with Alt a tenth of one.

- The photo changes while the slider moves, but only the end is one step for undo.
- Where several sliders have the same label, `spokenLabel` tells them apart for screen readers: "Brightness, Dark".
- Give the value a unit where there is one, through `format`.
- On touch screens, the number, its field and the reset each have a target of at least 44 × 44 px (SPACE-2). In the two-row layout, give the track its own 44 px below the value so a tap on the number never moves the slider. Put `.touch-panel` on the panel or around the sliders in a dialog.
- In a form, `initial` is the usual value, to which it resets, and `onChange` rounds to what can be saved.

The number becomes a `.field` in place. It keeps the height of the line, 28 px with a mouse and 44 px on a touch screen.

With `inline`, the name, the slider and the value are in one line (`.slider-line`), where the height is scarce, as for the mask of a layer. On a touch screen the line stays 44 px high and leaves room for both the number and its reset beside the track.

## Color wheel and swatch

`ColorWheel.tsx`, with `.color-wheel` and `.color-wheel__mark`: the direction is the hue, the distance from the middle the saturation. It fills the width of what is around it.

- **Mouse and finger:** a press puts the mark there, and a drag moves it. A press on the mark only holds it, so the colour does not jump. The page does not scroll while a finger is on the wheel, so leave room beside and below it for scrolling. A double click resets it, as with a slider.
- **Keys:** it is one stop for Tab, with the focus ring. Left and right turn the hue by 1°, up and down change the saturation by 1, with Shift ten times as much.
- **Screen readers:** it is a `slider`. `label` says which colour it is, "Color, Dark", and its value has both numbers.
- One movement is one step for undo, through `sliderEvents` (EDIT-5).

A mark at the edge stands out of the wheel: leave 12 px, also with `scroll-margin`. After a reset with a key, the focus goes to the wheel, as its button is hidden.

**Several wheels** are in sight together (LAY-20). `wheelLayout.ts` measures the area of the tools and takes the form in which they are largest, between 64 and 144 px:

| Form | When | What a wheel has |
| --- | --- | --- |
| `full` | High area | Below it name, reset and brightness, in two columns |
| `below` | Lower panel of a desktop | Below it name and reset, in two columns |
| `beside` | Phone | Beside it name and reset, in two columns |
| `row` | Small phone, on its side | Below it the name, all four in one line |

Without its slider, a dot beside the name says that the brightness is changed, and a sentence says where it is. With text at 200 % the wheels keep their size in px, and the tools scroll.

- The name is a button that makes the wheel large. The large one takes the place of all of them, and the area is always as high as the higher of both, so nothing below it moves. It has hue and saturation as numbers that can be typed, and the brightness, in a low area beside it. Beside it, its name has a line of its own. In the lowest area it shares it with "All wheels", which is only an icon then, so the name is never cut.
- "All wheels", Escape or, in the app, the back of the phone (`useBack`) leads back, and the focus returns to the name.
- Only the wheel that changes is drawn again: a drag does this for every picture of the screen.

`.color-swatch` is a round button of 44 px that shows a colour. The chosen one of a group has `aria-pressed="true"` and a ring. Name every swatch with an `aria-label`. Beside the swatches, the browser's colour input takes its corners from `--radius-card` in `components.css`.

## Taking a value from the photo

`ToneDroppers.tsx`: buttons with a pipette and words, `.btn--secondary .btn--compact`, which take a tone from a place in the photo, such as "Pick black" in the levels. Two of them stand side by side.

- While one waits for a tap, it has `aria-pressed="true"`, and a sentence below says what to choose. Pressing it again or Escape ends it.
- It ends as well when the button is no longer there, for example with another channel. Nobody taps on a photo without knowing what for.
- After the tap it is over. The photo has a pointer like a cross while it waits.

## Menu

[One command per row](controls.md#a-flat-menu) applies to both menu types. The shared `.menu` has the popover shadow. The unframed `.menu-item` has a 44 px target, 36 px for a mouse in a context menu. The hover surface, pressed feedback and inset focus outline come from the shared styles. Set `danger` for the quiet red `.menu-item--danger` in the last group.

`OverflowMenu.tsx`, with three dots or a button with a text. It brings the arrow keys, Escape, and the return of the focus.

- On a phone it opens as a sheet at the bottom, with its name above the entries.
- What takes several photos says how many: "Print 1 photo…", "Slideshow of 23 photos".
- The most frequent entries come first, related ones form a group (`separated`), deleting is in the last group with actions on the photo.
- An entry that cannot be used now is left out, as [specified](../../openspec/specs/adaptive-layout/spec.md). An empty trigger stays in place with `aria-disabled`. If the last command disappears while open, the menu closes.
- An entry that asks for more in a dialog or form ends with "…" in its visible and accessible name (MENU-3). This includes "Export…", "Add to project…" and "Share gallery of 23 photos…" in a context menu, **Share** or **More**, even when the menu opens as a sheet on a phone. An immediate action such as "Turn right" has no "…".
- Something that is on or off is an entry with `checked`.
- `hint` is a second line in small letters, such as the account that "Log out" ends.
- An entry with a key names it in `shortcut`, but only if the key works at this moment.
- The three dots always open a menu, never a dialog. Their button is `.icon-button`, which `OverflowMenu.tsx` brings. On a row, card or tile, `trigger="plain"` gives the dots the same hit area without another edge. On a photo, keep the contrasting ground. On a page it is called "More actions", at a row or a tile "Actions for {name}".
- Deletion uses the bin. Removing from a project may use the folder with a minus to distinguish it from moving to the trash.
- Give related commands consistent icons. Where only some actions need one, the empty icon slot keeps all labels aligned. "Open in new tab" has `NewTabIcon`.
- No menus in menus. With more than about 12 entries, look for a better place. A project has three: **Share** in the header makes something out of the photos, **Actions** beside the number of selected photos changes them, and **⋮** has the project and the application. `shareItems` and `photoItems` have the entries of the first two, also for phones.
- **Open project photo on a phone (MENU-5, MENU-6).** The sheet under **⋮** puts the choices side by side as [tabs](#tabs). **Actions** has edits, turning and removing, **Photo info** changes the data, **Share** has output and the slideshow, and **Project** has stacks, adding to projects, keeping photos on the phone and settings. Omit empty tabs. Keep the tabs still while the single list below scrolls. Shift + Tab from an entry goes to the tabs, the left and right arrows change tabs and the down arrow returns to the entries.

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
- The current one has `aria-current="page"`, the ground `--surface-muted` and `--text`: `.nav-link`. A place whose page below it is open looks the same, with `aria-current="true"`.
- Pages below a place are a second row under the header on a desktop, always all of them and in the same order (`navPages.ts`). On a phone they are in the menu, and the arrow back leads to the first page of the place. At most 6 pages below a place: a seventh is a sign that something stands in the wrong place.
- **Jump marks** for the parts of a long dialog: `SectionNav.tsx`, above the content that scrolls. They look like the navigation, but only scroll: all parts stay below each other on one page. The part that is read has `aria-current="true"`, never `"page"`.
- Desktop: in the header. Phone: at the bottom. Phone on its side: on the left. The rail and the page inset share `--nav-rail-width` (4.75 rem plus the safe left inset). Both phone bars use `.nav-link` with `.bar-word` for the word below the icon.
- Only a bar with three places uses `.bar-word--few` to let the words grow further. At 360 px with text at 200 %, check that “Mediathek” and “Farbprofile” stay inside their own links (LAY-14, NAV-1). At 844 × 390, check that “Farbprofile” stays on one line. An English label such as “Color profiles” may wrap between words (NAV-3).

## Header

One line, on a desktop with the pages below the place as a second one: back or logo on the left, then the title, actions on the right. On a phone, use at most three round action buttons after the title, including the menu, which is always last. Back and the previous and next photo arrows are navigation (SCREEN-7). The title names the page or the project, not the app, and is never cut to a few letters: if there is little room, buttons lose their words first (`useNarrowPage`, `usePageFrom`). Where there is room, each has its word, except the menu. On a phone, the row has `.phone-bar`: with large letters, its round buttons grow only as far as all of them fit on 360 px, and the logo makes room for the title. The title has `.phone-title` and grows as far as a word such as “Papierkorb” fits. The name of a project has `.phone-title--project` as well.

In `AppHeader`, keep a short page title on one line. Let a longer one wrap to a second line inside the same row, even at the usual text size. At 24 rem or less, leave 8 px on each side and 4 px between items, including the action buttons. Keep at least 44 px for each button. At 360 px, both “Collages, books and films” and “Collagen, Bücher, Filme” must fit beside the back arrow, New, Assistant and the menu. Check both titles at 200 % text size as well. At 15 rem or less, a third line fits inside the existing header. Use it when needed, for example on a 360 px phone with the English title at 200 %. If a name such as a gallery title still does not fit, end the last line with an ellipsis and keep the full text in the heading (LAY-11).

In the project grid on a phone, the name can use two lines inside its button even at normal text size. Clip long names with an ellipsis inside the button and keep the full name available when renaming. With a photo open, keep the second line for its position. If the chat leaves too little room for a desktop header or a saving problem needs more space, let controls wrap before the title disappears.

For the assistant (LAY-1, LAY-11), count the other controls in the same header. A page beside the chat drops the word below 1180 px at the usual text size. The project uses the following widths **after** subtracting the chat. The labels stay the same between grid and detail views so the buttons stay in place. Icons retain their accessible names and titles.

| Available width at the usual text size | What fits in the project header |
| --- | --- |
| Below 1180 px | Projects, the project name and the view keep their words. The settings are in the menu |
| From 1180 px | Filters and Export have words. Settings has its own button |
| From 1280 px | The grid adds the size slider before View |
| From 1400 px | Auto and Share have words and the logo fits beside Projects |
| From 1600 px | Import and Assistant have words |
| From 1680 px | Settings has its word |

## Action bar

`ActionBar.tsx` takes the place of the navigation while photos are chosen on a phone. 3 to 5 actions with icon and short name, deleting is last. The full name is the `aria-label`. Everything else gets `more` and is in the menu **More**, before deleting. On a desktop, the actions of the library are above the photos by the same rule, with icon and full name: at most five and **More**. Below 1400 px, the library keeps only "Add to project" and "Export" beside **More**, so that the filters that are set have their room in the same row. With `onPhoto`, the bar stands in the dark frame of an open photo, and a line keeps deleting apart.

The limit of five includes **More** and any button that opens a choice. In the library on a phone, keep **Add**, **Export**, **Turn**, **More** and **Trash** in that order when available (SEL-7). **Turn** opens its own `OverflowMenu.tsx` with **Turn left**, **Turn right** and **Turn upright**. Put occasional actions such as **Use AI ratings** in **More** so they never displace **Turn** or **Export**.

## Selection

`SelectMark.tsx` has the circle that says whether a photo is selected, white with `--primary` and a check mark. `SelectButton` turns the circle into a button on wide screens. In the project grid, `alwaysVisible` keeps it in sight on every tile. In the library it appears under the pointer and stays visible for selected photos and on touch screens. With `row`, it stands at the end of a row of a list. Selected tiles also have a frame in `--primary` (`ring-2 ring-primary`), and are not paler than the others. The frame lies above the photo. In the filmstrip, the photo that is shown has a border in `--text` around it, which is not the frame of a selected one; it can have both.

`SelectedCount` in `SelectedPhotos.tsx` shows and announces the number of selected photos. In the desktop project grid it stands beside **Actions**, separate from the position and the number of picks.

`SelectedPhotos.tsx` is for pages where a photo can be selected at any time, such as **Similar photos**, **Where else?** and the page of a person. On a desktop, `SelectedAtTop` holds the top of the page in place while the photos scroll, with the number beside the actions. On a phone, `SelectedAtBottom` takes the place of the navigation: the number, and the [action bar](#action-bar) below it. What moves photos to the trash is last and not filled.

Selecting works the same in the library and the trash: a click opens a photo, and the circle, `Ctrl`, `Shift` or **Select** begin a selection, in which a click selects. On a phone, a long press does it, and the actions are in the bar at the bottom. **Similar photos** is another task: there, every photo always has a button that selects it for the trash, because the photos are compared and not collected.

## Dialog

| Component | For |
| --- | --- |
| `ModalShell.tsx` | A task with buttons at the end: create, export, confirm |
| `OverlayDialog` in `Common.tsx` | Something to look up or change without "Save": filters, shortcuts. Can be a popover at its button. A click beside it closes it, because nothing in it can be lost |

Both are a sheet at the bottom on a phone. [When to use a dialog](patterns.md#dialogs) is a pattern.

- The header has the title and "×". `DialogHeader.tsx` brings the "×" as `.icon-button` for every dialog; nobody builds one of their own.
- **A dialog with one task:** the footer has "Cancel" (`.btn--secondary`) on the left and the action (`.btn--primary`, or `.btn--danger`) on its right.
- **A dialog that saves itself**, or whose answer is already given: the footer has only "Done" as `.btn--secondary`, and no "Cancel", because nothing is left to take back. `ModalShell` does this with `done`. "Done" is never filled: it starts nothing.
- **A dialog that only shows something**, such as the info of a photo: `OverlayDialog`, which has only "×".
- The word for not doing it is "Cancel". Two buttons never do the same.
- The button of the [assistant](#assistant) is before the "×", once the AI is switched on. A question with `danger` has none.
- Escape and "×" close the dialog. The focus goes in and back to the button that opened it.
- Use `closeDisabled` in `ModalShell` while the dialog must wait for a result. It disables "×" and the standard "Cancel", "Close" or "Done" button. Escape and Back on Android leave this dialog and any underneath open. If the task can be stopped, give it its own action in `footerRight`, such as "Cancel export" (DLG-7, FB-13).
- A dialog with several views, such as `ImportDialog.tsx`, has `steady`: the same room for each of them, so that it does not jump.
- Forms use `formId`, so that Enter sends them.
- Confirming needs only a sentence and two buttons. To delete a project, its name is typed.

## Popover

`Popover.tsx`, with `.popover`: more about what its button shows, such as the ring of an import. It hangs below the button and points at it, on a phone as well. Near the bottom of the window, where it would have less than 320 px, it opens above the button.

- It opens on request only, never by itself.
- Escape and a press beside it close it, and the focus goes back to its button. When the page changes, it is closed.
- It has no "×": closing it changes nothing. If it is about work that goes on, a sentence in it says so.
- What ends or gives up something is a button with a verb: "Stop import", "Do not import".

**Question in a panel:** `DeleteQuestion.tsx` asks before something is deleted for good where no dialog fits: a gallery comment or reply, a version or look beside a photo, or a piece of music in a list inside a dialog. It is a `.message--warning` with one sentence about what is lost, "Keep" (`.btn--secondary`) on the left, and the deleting on its right as `.btn--danger-plain`. "Keep" has the focus. Filled red stays in the footer of a dialog.

**Whole screen:** a view that is opened from a grid, such as an open photo or a comparison, goes back with an arrow at the top left: `.icon-button`, with `.icon-button--photo` on a photo, named after where it leads ("Back to the groups"). What plays by itself, a slideshow or the preview of a film, ends with "Close" as `.btn--photo`. A page goes back with a link that looks the same: `Link` with `.icon-button`.

## Section

`Section.tsx` for a part of a page, a dialog, a card or a panel that has a title, such as every part of the settings. It always has the same structure, in this order:

1. The title, an `h3` in `text-subhead`. On a page it is `page`: an `h2` in `text-title2`.
2. One sentence directly below the title, which says what the section is for, in `text-footnote text-text-muted`. It never stands below a control.
3. The controls, each in the form of its action, as wide as the section.

The one action of a section, or a value that sums it up, is its `side`, at the right end of the title.

Above every section but the first of its group stand a line and 24 px. On a page there is no line, because the boxes in the sections separate them already: the page sets 32 px between them (`gap-8`). A `Section.tsx` inside another one is a subtitle: one level lower, in `text-body font-semibold`, without a line. What explains a single control stands at that control: as the second line of a switch or an option card, or as `.field-hint` below a field. An explanation is never only in a `title`, which a phone does not show.

A state is `StateSign.tsx`, an error `.field-error`, a problem that the user can solve `.message--warning`, and news a plain `.message`. None of them is a sentence in a colour of its own.

## Notice

`NoticeBar.tsx`: one sentence at the bottom about what just happened, usually with "Undo". It leaves after 6 seconds, or 12 with an action, and waits while the pointer or the focus is on it. A failure (`failed`) has a sign in front, stays until it is closed, and offers "Try again" if that can help. `second` is another thing to do now, such as opening the project that got the photos; "Undo" stays the first one. Undoing the step with `Ctrl+Z` closes it as well. It never holds the only way to something important, and never covers controls: what stands at the bottom has `data-keep-clear`, and the notice stands above it.

## News above the page

`PageNotice` in `PageNotices.tsx`: something that waits for an answer, such as a login from a new device or damaged photos. It says what happened, offers one or two actions, and can always be closed, also by those who are not sure yet. The answer is `.btn--secondary`, a second choice `.btn--plain`, both with `.btn--compact`; no button repeats what "×" does. It takes its height from the page and never covers anything, at most 45 % of the window: with large letters on a phone, its text grows only as far as a usual message fits, and a longer one scrolls, while the answers and "×" stay in sight. News that comes after the page and can wait, such as a question or a new version, asks `useOnNextPage` and is shown with the next page, so that nothing moves under a finger. Only what changes what the user may do now, or is about the safety of the account or the photos, comes at once. On a phone, only the first one is shown, and the next follows when it is closed. `App.tsx` has the only `PageNotices`; put new ones there, and show them only on the pages they are about.

## State of saving

`SaveStatus.tsx`, in the header: "Saving…", then "Saved", in a fixed width so that nothing moves. If changes wait because of an error, it becomes a `.btn--secondary` with the colours of an error, the number of photos and "Try again". The reason is in its hint: no connection, no answer, or a server that needs an update to keep these edits. On a phone (`compact`) only that button is shown.

Edits, ratings, colour labels and picks go through `shared/saving/outbox.ts`, which keeps them on the device across reloads and retries automatically (SAVE-9). Do not send them with a request of your own. Only report completion after confirmation. [Other changes and failures](patterns.md#sending-and-saving)

## Message

`.message` stays where it belongs: in a form, dialog or panel. `.message--danger`, `.message--warning` and `.message--success` change the colours. An error has `role="alert"`, news has `role="status"`. The text itself says what kind it is, not only the colour.

**Connection warning (P3, FB-8).** Before someone logs in or creates the first account, show the [warning about an unencrypted connection](../../openspec/specs/accounts/spec.md#requirement-warning-without-encryption) in the form above the submit button. Use `serverOrigin()` to check the connection. On iPhone and iPad the page address `arciva://server` is the same for HTTP and HTTPS.

**Content that could not be loaded:** `LoadFailed.tsx`, in the place of the content, whether it is a page, a list or a part of a panel. One sentence says what is missing, and "Try again" is always beside it, or below it where there is no room. Return the request from `onRetry` so the button can show "Trying again…" and prevent a duplicate. Pass `busy` when the parent owns the pending state. A failed retry leaves a way to try again. `.field-error` is only for what the user has just done or written.

**A required preview (P7, FB-7, FB-16).** In `MergeDialog.tsx`, keep **Merge** disabled until the latest [HDR or panorama preview](../../openspec/specs/photo-merge/spec.md#requirement-preview) is visible. Even a return to the same shape starts a new request. Show progress in place and ignore earlier pictures and errors. If the preview fails, **Try again** requests just the preview and keeps the choices.

## Progress

- **Known length:** what happens in words, below it `<progress>` without any class, and below that "12 of 40" in `text-footnote text-text-muted`, or the share if there is nothing to count. Never without a `value`: it would look empty. When the length is no longer known, `.progress-unknown` takes its place.
- **Unknown length:** a word with `role="status"`: "Loading photos…". The assistant uses `.agent-thinking`. If it can take longer than some seconds, add a number that rises, such as the files found so far, and a `div` with `.progress-unknown` and `role="progressbar"`: see `ReadingFiles.tsx`. With reduced motion, it has stripes over the whole length, as a part that stands still looks like "half done".
- **When there is no count yet**, as in **Where else?**, show the measured wait in seconds below the indeterminate bar. Keep the seconds outside the live region so a screen reader announces only the task. Never guess a share or time left. **Similar photos** has a count and shows how many photos have been compared out of the total.
- **A question that Arciva does not ask itself**, such as that of the browser before it hands over a folder: say beforehand that it comes and why, and show the same view until it is answered, with **Cancel**. See `ReadingFiles.tsx`.
- **Work that fills an empty page or dialog:** `ProgressState.tsx`, for both kinds. From top to bottom: icon, what happens (`text-headline`), the bar, the numbers in one line below it (`text-caption`), what comes next (`text-body`), and at most one button. `ImportProgress.tsx` and `ReadingFiles.tsx` use it.
- **Work at one place that somebody waits for:** `WorkMessage.tsx`, beside that place: what happens (`text-headline`), the seconds since it began, and **Cancel**. While a model is loaded for the first time, the bar and "Loading the model, 42%" are below. The place itself keeps a white edge with a dark line around it, which is seen on every photo. Only the area inside pulses with `.work-place`, calmly and not at all with reduced motion, and only where the work runs, not where it waits. The message only appears after 300 ms, stays in the visible part, and covers the place only if there is no other room. The seconds are not announced: a `role="status"` beside it says once what happens and how it ended. **Cancel** and Escape really stop the work, and a late result is not used. With large letters on a phone, the words are smaller, so that the place stays free. If it fails, `WorkFailed` takes the same place, with the warning sign and "Try again". On a photo, `WorkOnPhoto.tsx` does all of this.
- **A page or list that loads:** `Loading.tsx`, one sentence that names what is loading: "Loading the galleries…". It is muted and in the middle of the free room, also in a dialog.
- **A setting that comes from the server:** keep the title and hint in place. Until the first answer, put `Loading.tsx` where the switch, action or list belongs (FB-14, FB-18). A switch that looks off or an empty list would give a false answer. On failure, use [`LoadFailed.tsx`](#message) there and retry only that request (FB-16). Keep values already shown during a refresh.
- **Without a connection:** a question to the server waits for the network. That is neither "loading" nor "empty", and it must never look as if the photos were gone. `Loading.tsx` then shows `NoConnection.tsx` by itself: "No connection", and that nothing is lost and it loads by itself later. A page with grey shapes asks `useNoConnection` and shows it in their place. What is already loaded stays in sight. The code of a page or a dialog can be missing too, so it is loaded with `lazyFile`, which shows `PageWaits.tsx` or `DialogWaits.tsx` until the server answers. When Arciva starts, `StartWaits.tsx` stands in the place of the login, which only comes when the server says that nobody is logged in. Only `isPending` of a question tells whether there is an answer: `isLoading` is also false while it waits for the network, so it is not used for this.
- **When only part of a panel is missing** (FB-16, FB-18), keep local controls and loaded entries usable. For example, show the built-in looks while the user's own looks load. Give `Loading.tsx` an `inlineOfflineHint` that names what will load automatically. It uses a short line of `NoConnection.tsx` in the same place. If the whole library is waiting, one message for the page covers the albums too. If just the album request fails, put `LoadFailed.tsx` at the album row and retry only that request.
- **Content that arrives:** where its shape is known, grey shapes of the same size, instead of the sentence, such as `ProjectTileSkeleton` in `ProjectTile.tsx` and `PhotoGridSkeleton` in `LoadingPhotos.tsx`.
- **A photo in a grid:** `GridPicture.tsx`, with `.photo-place` until the photo can be painted: a quiet area in the shape of the photo, or of the whole tile if the photo fills it. No shimmer: hundreds of tiles would move at once. What comes from the cache appears at once, everything else fades in. A photo whose picture does not exist yet shows `PendingPhoto.tsx` instead.
- **Something that goes on for days**, with other people: the steps in a row, each with its number, or a tick once it is done, its name, and below it the day. The current one has `aria-current="step"`. Below the steps is one sentence that begins with "Next:", and the button for it. See `GalleryFlow.tsx`.
- **Part of a list:** `LoadingNotice` in `LoadingPhotos.tsx` says how much is there, and numbers that can still grow end with "so far".
- There is no spinner.

**A long task** goes on while the user does something else. Its one place is the ring in the header, `ProgressButton.tsx`:

- It is in the header of every page, in `ProgressSlot`, and says how much is left. Only a draft on an upright phone has no room for it. Its middle shows whether the task runs, is paused, is done or needs help.
- More about it is in its [popover](#popover). Nothing about it lies over the page by itself.
- What the user has to know or do, such as photos that failed, is also [news above the page](#news-above-the-page): `ImportNotice.tsx`. Closing the news leaves it in the ring.
- **Hiding never looks like ending.** An "×" beside something that runs could mean both.
- Write "Keep Arciva open", not "this page": it can also be a program with a window of its own.

`ImportStatus.tsx` is the ring of an import. `AnalysisStatus.tsx` is the one of the AI, once the photos themselves are ready, so there is only one at a time. `ImportQueueDialog.tsx` has all details of an import, and `ImportProgress.tsx` takes the place of an empty page while its first photos are on their way.

- Use "Hide queue" while the import runs or waits. Say that closing the queue leaves the import unchanged. Only "Stop import" leaves out waiting photos (FB-13).
- Show success only when every file arrived. Keep the result visible while the queue is open. If any failed, show the count with a warning sign and offer "Try again" for those files (FB-7, FB-8).
- A long list can start with a few rows. Give a button with the remaining count to reach every failed file and its reason, every folder and its progress, and every unreadable path before the import starts (SAVE-4, SAVE-6).

## Empty page

`EmptyState.tsx`: icon, title, one sentence what the page is for, and the first step. No search and no filters. Check [why the list is empty](recovery.md#decide-what-to-show) before choosing this component. Use `HiddenEntries.tsx` for the temporary switch in People and things. An archive link belongs in the extra space of the empty view.

When filters hide everything, `NoResults.tsx` offers "Clear filters". Set `projects` for projects and the archive. For photos, set `incomplete` while more can arrive. Keep the heading and explanation together in the status. The actions follow it. Let the parent supply the available room and scrolling. A fixed fraction of the window can push the action below a short panel. While a [search by meaning](../user-guide/suggestions.md#search-by-meaning) runs or after it failed, `MeaningSearchState.tsx` takes the place of the photos.

## Badge

`.badge` for a number or a short fact, `.badge--photo` on a photo (RAW), `.badge--ai` for a suggestion. `.badge--news` for what has arrived and nobody has looked at. A number at a button is `CountBadge` in `Common.tsx`. One badge has one of these forms, and is never put together from single classes. A state that changes, such as on or off, is a [sign](#sign-of-a-state). A badge cannot be clicked. A dot without a number only says that there is news, and the button says it in its `aria-label`.

## Sign of a state

`StateSign.tsx` for something that is watched, such as a computer that helps or a way in which photos are found: a word with a small mark in front of it. The tone says how much it asks for: `good` is a green circle, `quiet` a hollow one, and `warning` a yellow diamond. The marks differ in shape, and the word alone is enough. Next to a warning stands a sentence that says what helps. It is also the state of a function that a button turns on: "On" is `good`, "Off" is `quiet`, and these are the only two words for it.

## Map of devices

`DeviceMap.tsx`, with `.device-map`: up to three cards with a line between them, for how parts work together. Beside each other on a desktop, below each other on a phone. It is a list for screen readers. It only shows; what can be changed is below it.

## Key

`.kbd` shows a key in the list of shortcuts: `<kbd class="kbd">`. Beside an entry of a menu, the key is plain text.

## Cards and tiles

- **Size of photos:** `ThumbnailSize.tsx` uses `SliderControl` in one line before the view switch. Keep the minimum width and its unit together on one line, including on a touch screen when Reset is available. Resizing keeps the top photo in sight (NAV-8).
- **Project:** `ProjectTile.tsx`. A tap anywhere opens it, the menu is a button of its own.
- **Photo:** `AssetTile.tsx`. The photo fills the tile. At the top left is the type, at the bottom left the rating, at the top right the mark for choosing.
- **Pictures to choose from:** use `.choice-tile` for the photos in the assistant, the import and pairs of colour charts. For groups of small pictures, `.tile-choice` has three in a row, and two if large text would leave no room for the names. Looks and lookup tables use it.
- **Look:** in `LooksTool.tsx`. The photo with the look, its name below, and a line in `--primary` around the chosen one. A tap applies it. The first tile is always "None", which takes it away. The user's own looks have their menu in the top right corner, on `bg-photo-control`, so that it can be seen on every photo. Its name has up to two lines. Until the picture is there, its place is an empty area in `--surface-muted`, never the photo without the look. Pictures in sight come first. A look that was deleted has "Only in this photo" below its name. Groups stand above as chips in one row, the strength below, with the name of the look.
- **Photo that is not on this phone:** `BlurredPhoto.tsx` shows its colors, blurred, with a cloud. Only the app for phones uses it, while mobile data is saved. It is no error, so never use the sign of `BrokenPhoto.tsx` for it.
- **Opens without the server?** `PlaceSign.tsx`, only in the app and only without a connection: a cloud for what needs the server, a phone with a check mark for what opens from the phone. `OfflineNotice.tsx` has the words for the cloud. It takes the place of the plain phone, which says where a photo came from.
- **Photo that could not be read, or was not uploaded:** `BrokenPhoto.tsx` takes the place of the picture, with a sign and words. Never an empty area: it looks as if the photo were still loading.
- **Card:** recipe `rounded-card border border-border bg-surface p-4`. Follow [one frame per group](controls.md#one-frame-per-group). Inside, use `bare` lists and disclosures.

## Lists and data

- **List:** `List.tsx` is one box, `rounded-card` with a line, and a line between its rows. A list without rows is its `empty` sentence in the same box, in `text-body text-text-muted`. Inside another box, such as a `Disclosure.tsx`, it is `bare`: there is no card in a card.
- **Row:** `ListRow` in `List.tsx`, at least 44 px high, title in `text-body font-semibold`, below it `text-caption text-text-muted`, a `.badge` beside the title. A small picture before the title is `media`.
- **Row that can be tapped:** as a whole, with `--surface-hover`. `to` leads to a page and `onOpen` does something, such as choosing a project and going on; both have an arrow at the right end. `choice` is a radio button before the title, where one of the rows is chosen. If a row cannot be tapped, its second line says why.
- **Action of a row:** exactly one is a button at the right end, `btn btn--plain btn--compact` or `btn btn--danger-plain btn--compact`. More than one are a [menu](#menu) ⋮ at the right end, named "Actions for …", with deleting last and a trash can. `ListRow` decides this from the number of `actions`. A form that an action opens stands in the row, below its title.
- **Switches in a list:** `ListItem` with a `SwitchRow.tsx`, for things that are turned on one by one, such as the albums of a backup.
- **More than fits at once:** "Show more" is a `btn btn--plain` below the list.
- **Not a list:** what has settings and a state of its own, such as a computer that helps, is a [card](#cards-and-tiles). Its empty state is the `empty` sentence of a `List.tsx`.
- **Tree:** `FolderTree.tsx` for folders in folders. The arrow opens a folder, its name shows the photos. Each level is 16 px further in. `DateTree.tsx` looks the same, for years, months and days that are loaded once they are opened.
- **Long grid:** `VirtualizedAssetGrid.tsx`. The Tab key stops at one photo, the arrow keys, Home and End move from there, and with `onKeySelect`, Space and Shift select (`useGridFocus.ts`).
- **Order:** how a list is sorted is visible beside it, not hidden in the filters. For photos, `SortSelect.tsx` has the same four orders in a project and in the library.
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

Both edges between the photo and its panels use `.panel-resizer`. Each has the role `separator`, a name and a value for its current width. Dragging and the arrow keys move the same edge.

`PanelSection.tsx`: a section that opens and closes, separated by a line, for the panels beside a photo. The arrow is on the left, and the button has `aria-expanded`. `QuickFixGroup.tsx` is the same for a tool for editing, with room on the right for its eye, its reset and "Auto". Both scroll into sight when they are opened (`showOpened.ts`, LAY-21). In a dialog, on a page and in the settings, `Disclosure.tsx` does the same: native `details` with one arrow on the left, at least 44 px high, closed at first. It brings its own frame when standing alone. Use `bare` inside a card or list. Use it for what is needed rarely. A `details` without it is not used.

**A control that stays in sight:** `PanelBar.tsx` keeps a control at the lower edge of the panel while the list above it scrolls, such as the strength of a look below all looks. It covers at most a quarter of the panel. In a lower panel, or with very large text, it is only at the end of the list, so that the list keeps its room. `onFarAway` tells this, and the title then needs a small button with the value that leads to the control (`LooksGroup.tsx`). While there is nothing to set, it is not shown but keeps its place, so nothing moves when it appears. It also makes sure that what has the focus is never behind it.

## Stack of layers

`LayersTool.tsx`, pinned above the tools of the edit panel: a header with "New layer" (`NewLayer.tsx`), the list, and the photo as the foundation (`PhotoFoundation.tsx`, `.photo-foundation`). The tools for the mask (`MaskTools.tsx`) are the part "Mask" below, before "Light". On a phone they take the place of the list.

- `.layer-list` is as high as its layers, up to two rows, or three to four in a high window if there are more (`data-many`). Their number is in the header. The other parts have a constant height: `.layer-controls` with three lines for the tool and one for the layer, and `.layer-tools-placeholder` as long as there is no mask to change. So nothing below moves while somebody works.
- Templates (`LayerTemplates.tsx`) are the second tab of the question in `NewLayer.tsx`. Those of the user come first. A switch reveals the optional photo effects, with a disclosure for choosing which to show. `.template-picture` shows the open photo with the effect where it usually applies. With large text on a phone the name goes below the picture. `SaveTemplate.tsx` makes a template from a layer. `.tone-choice` is a `ViewSegments` over the whole width of the panel.
- `.photo-hint` says on the photo what to do there. It takes no clicks and goes with the first step. With `.photo-hint__action`, it offers the one thing that helps, such as "Show" for a hidden layer.
- `.tap-area` covers the photo while a tap chooses a place. With the keyboard, it shows a cross (`.tap-area__cross`) that the arrow keys move.
- With very large text, the tools of a mask take a second row, a row of the list leaves out its picture and its handle, and the tiles of a choice stand in one column.
- A click only chooses. What brings the user back to the whole photo is a row of its own.
- The eye of a row shows and hides the layer at once. It is the only checkbox in the tools for editing that is not a `SwitchRow`: a switch in every row would leave no room for the name.
- A row is sorted by its handle, with the arrow keys on it, or in its menu. Its name is changed with a double click or in the menu, and Enter or Escape lead back to the menu. A layer that is alone has no handle.
- What cannot change a layer stays in its place in gray and says why (`wholePhotoOnly` of `QuickFixGroup`). What can has an edge in `--primary`.

## Samples of grain

`GrainFilms.tsx`. Chips choose the kind of film, and each tile shows a film on the photo of the user, with its name below. The tile is `.choice-tile`, a `button` with `aria-pressed`, which also gives it the chosen look and the ring of the focus. Three of them stand beside each other in a panel of 320 px, so that the films and **Amount** are seen together. Such a sample shows one pixel of the photo for each pixel of the screen and is cut at its edges, never made smaller: grain that is made smaller is another grain. Until its sample is there, a tile has a quiet area of the same size: a photo without grain would look like **None** (FB-4). `placeForGrain` finds the calmest part with middle tones, because leaves hide grain. What is special about a film is explained below the tiles once it is chosen, because a phone cannot hover. The sliders below keep their place also for **None**. `JudgeHint` says where grain is judged, and its button leads there. Its texts lie above each other, so its height never changes.

## Assistant

See [People and agents](agents.md#the-assistant-in-arciva) for what the chat knows, when it asks and how a user can take back a change.

`AgentPanel.tsx`, on every page. It shares the screen with the page and never covers it: from 64rem (1024 px at the usual text size) it is a column on the right, which `ResizeHandle.tsx` makes up to half of the screen wide and "Half of the screen" sets to exactly that. Below, the page has the upper half and the chat the lower one, and on screens lower than 500 px they are side by side. It never fills the whole screen. Its content is at most 48 rem wide (`.agent-column`).

- `agentSize.ts` keeps the width and gives it to the styles. `index.css` turns it into `--agent-beside` and `--agent-below`, the room the chat takes at the right and at the bottom.
- `.app-screen` ends above the chat by itself. Keep the header and navigation inside it, outside the scrolling content (LAY-2). What is fixed to the screen but belongs to the page has the class `.beside-agent`.
- `AgentChats.tsx` is the list of the chats, in the place of the conversation. The name of the chat in the header opens it. It is built from groups with a title (`groupChats`): the open project, the other projects, the rest. A row has the title, the time of the last request, and an `OverflowMenu` for rename, project, archive and delete; what needs a field or a second look is a `ModalShell` with `ofAssistant`, which covers the chat. It has to fit into 320 px.
- **Comparing photos** (AI-5, INPUT-1). With AI on, `CompareDialog.tsx` shows `AgentButton` at the end of the header. On a phone it follows the zoom controls. It uses an icon on phones and beside a wide chat. With AI off, it leaves out the button and the space for it (AI-6). The chat keeps the project and uses the compared photos available on the server as its selection (AI-9).
- **Beside a dialog:** `ModalShell` and `OverlayDialog` have its button in the header, move aside for it like the page: to its left, and on a phone above it. They report themselves to `shared/openDialogs.ts`, so that a request says which dialog, part and failure the user sees. A dialog with `danger` is a question: it covers the chat. `trapTab.ts` lets Tab go from one to the other.
- **After a failure:** `<AskAssistant about={message} />` below a `.message--danger` opens the chat with a question about it. It shows nothing without a message and while the AI is off. Passwords, tokens and keys are taken out.
- **Commands:** `AnswerText.tsx` shows what stands between lines of ``` as `.command`, with `CopyButton.tsx` below it.
- A page has to work in half of a screen of 1024 px, and in half of the height of a phone. `useRoomBesideAgent` tells the width that is left, and `useNarrowPage` when a header has to show icons instead of names. Below 760 px at the usual text size, `AppHeader` shows the places as icons too. The [space needed for names](patterns.md#layout) grows with the browser font.

## Controls on photos

- `PhotoSteps.tsx` puts **Previous photo** and **Next photo** together just after the position. In the library and in a project they sit outside the photo, in the header on a phone and below the photo on a desktop. The pair stays in place at the ends of the list, with one button disabled. A single photo needs neither button.
- `ZoomControls.tsx` at the bottom right, `CompareButton.tsx` at the top right, on `--photo-control`.
- `VideoPlayer.tsx` takes the place of the photo for videos, with the controls of the browser. If it does not know the format, it offers the download.
- `PhotoTonesPanel.tsx` at the bottom left, on a phone at the top left: the histogram. While the tools for editing are beside the photo, `HistogramBar` shows it above them instead (`.histogram-bar`): curves with the numbers below, and beside them in a window of at most 900 px in height. A line for the data of the camera keeps its room without them.
- `StackBadge` in `Views.tsx`: the number of photos in a stack. In a grid it is a button of full touch size, in the film strip only a sign.
- `SplitView.tsx`: the line between before and after.
- `Stage.tsx` in `features/creations`: a page with photos and texts that can be moved, with round handles at the corners of the chosen one, and thin lines in `--primary` where it snaps.
- `Slideshow.tsx` shows photos on the whole screen. During playback the controls fade out after three seconds of inactivity and become `inert` (KEY-1). Tab and Shift+Tab reveal them and move focus to the first or last control. The controls stay visible while one has keyboard focus (KEY-3, DLG-7).
- `CullingBar` in `MobileComponents.tsx` below the photo: stars, pick, reject, colour label. The same order everywhere. `PhotoFlags.tsx` supplies the tick and cross here, in each comparison column and in the photo menu. Its [words](foundations.md#icons) fit as a pair (BTN-8). Reserve two 44 px targets for the tick and cross before fitting their words. Check both targets after resizing the panels in either direction, including when the row wraps. The buttons report `aria-pressed`, the menu entries `aria-checked`.
- `ColorSwatch` in `Common.tsx`: every colour has its name as `aria-label` and `title`.

## Map

`useMap.ts` draws a map, `PlacesMap.tsx` shows photos on it, and `PlacePicker.tsx` lets people choose a place, marked with `.photo-map-pin`. They use [Leaflet](https://leafletjs.com). `.photo-map`, `.photo-map-marker` and `.photo-map-town` in `components.css` give it the colours of both themes. The land comes from [Natural Earth](https://www.naturalearthdata.com), which is public domain; `tools/world_map/build.py` builds it.

## Logo

`StoneTrailLogo.tsx` and `StoneTrailIcon.tsx`: three pebbles in a ring. It is not a button, and keeps its colours.
