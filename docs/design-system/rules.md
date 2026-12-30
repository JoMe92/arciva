# Rules

Every rule of the design system in one sentence, with a number. Use the number wherever a rule is meant: in a review, a pull request, a finding, a comment in the code.

> The header of the trash has two filled buttons. Breaks BTN-1.

- The pages behind **More** explain a rule and show how it is built. If a page and this list say different things, that is a [finding](findings.md).
- **Check** names a test, a step in the [layout audit](../../tools/ux-audit/README.md) (*Audit*) or a check a reviewer must make (*Eye*). The audit runs at the widths in LAY-14 plus 820 and 1280 px. Count only the cases each test or audit actually exercises. Record the evidence for each [review](reviewing.md).
- A number is never used again. A rule that is given up moves to [the end](#given-up). A new rule gets the next free number of its letters.
- The [specifications](../../openspec/specs) come before these rules. A rule that repeats a specification names it.

| Letters | About | Page |
| --- | --- | --- |
| P | [Principles](#principles) | [README](README.md#principles) |
| BUILD | [Building an element](#building-an-element) | [README](README.md#building-an-element) |
| REVIEW | [UX and UI reviews](#ux-and-ui-reviews) | [Reviewing](reviewing.md) |
| SCREEN | [Screens](#screens): what is where | [Screens](screens.md) |
| LAY | [Frame of a page](#frame-of-a-page) | [Patterns](patterns.md#layout) |
| NAV | [Navigation](#navigation) | [Components](components.md#navigation) |
| BTN | [Buttons](#buttons) | [Components](components.md#button) |
| MENU | [Menus](#menus) | [Components](components.md#menu) |
| SEL | [Choosing photos](#choosing-photos) | [Patterns](patterns.md#choosing) |
| DLG | [Dialogs](#dialogs) | [Patterns](patterns.md#dialogs) |
| UNDO | [Deleting and undoing](#deleting-and-undoing) | [Patterns](patterns.md#deleting-and-undoing) |
| FB | [Feedback](#feedback) | [Patterns](patterns.md#feedback) |
| SAVE | [Sending and saving](#sending-and-saving) | [Patterns](patterns.md#sending-and-saving) |
| PHOTO | [Photos](#photos) | [Patterns](patterns.md#photos) |
| INPUT | [Mouse, finger and keys](#mouse-finger-and-keys) | [Interactions](interactions.md) |
| EDIT | [Editing a photo](#editing-a-photo) | [Interactions](interactions.md#editing) |
| LAYER | [Layers and masks](#layers-and-masks) | [Interactions](interactions.md#layers-and-masks) |
| AI | [Suggestions of the AI](#suggestions-of-the-ai) and the assistant | [Patterns](patterns.md#suggestions-of-the-ai), [Agents](agents.md#the-assistant-in-arciva) |
| TRUST | [Trust and control](#trust-and-control) | [Trust](trust.md) |
| KEY | [Keyboard and screen readers](#keyboard-and-screen-readers) | [Patterns](patterns.md#keyboard-and-screen-readers) |
| WORD | [Wording](#wording) | [Patterns](patterns.md#wording) |
| FORM | [Fields and choices](#fields-and-choices) | [Components](components.md#fields) |
| LIST | [Lists, cards and tiles](#lists-cards-and-tiles) | [Components](components.md#lists-and-data) |
| COL | [Colours](#colours) | [Foundations](foundations.md#colours) |
| TEXT | [Text](#text) | [Foundations](foundations.md#text) |
| SPACE | [Distances and sizes](#distances-and-sizes) | [Foundations](foundations.md#distances) |
| SHAPE | [Shapes and levels](#shapes-and-levels) | [Foundations](foundations.md#shapes) |
| MOTION | [Motion](#motion) | [Foundations](foundations.md#motion) |
| ICON | [Icons](#icons) | [Foundations](foundations.md#icons) |

## Principles

Every other rule follows from one of these. If no rule fits what you see, name the principle.

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| P1 | The photo comes first. Controls are quiet, and leave when they are not needed | [Principles](README.md#principles) | Eye |
| P2 | One main action in each view. Everything else is quieter | [Principles](README.md#principles) | Eye |
| P3 | Phone and desktop are equal: the same names and functions, arranged for thumb or mouse | [Principles](README.md#principles) | Eye |
| P4 | Prefer undo for direct actions. Ask before irreversible changes and for decisions the assistant must leave to the user (AI-12) | [Principles](README.md#principles) | Eye |
| P5 | The user decides. Suggestions, requests and changes already made can always be told apart | [Principles](README.md#principles) | Eye |
| P6 | Never by colour alone. A state also has a shape, an icon, a word or a weight | [Principles](README.md#principles) | Eye |
| P7 | Respond to the user at once. Only report a change as saved after confirmation | [Principles](README.md#principles) | Eye |
| P8 | The user always knows where they are: the same frame on every page, and a way back | [Principles](README.md#principles) | Eye |

## Building an element

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| BUILD-1 | What exists as a component or a class is used, and extended if it almost fits. Nothing is built a second time by hand | [Building an element](README.md#building-an-element) | Eye |
| BUILD-2 | Something new is built from tokens alone: no fixed colours, no own font sizes, no own radii | [Building an element](README.md#building-an-element) | Eye |
| BUILD-3 | What is used in a second place is a shared component, described on these pages and shown in the gallery | [Building an element](README.md#building-an-element) | Eye |
| BUILD-4 | An element has all its states: normal, hover, pressed, focus, chosen, disabled, busy, error, empty | [Checklist](README.md#checklist) | Eye |
| BUILD-5 | These pages only name tokens, classes and components that exist | [Changing the design system](README.md#changing-the-design-system) | `designSystem.test.ts` |
| BUILD-6 | A gallery example of recovery shows the result of the action, can be repeated and needs no real account or data | [Try both sides of the action](recovery.md#try-both-sides-of-the-action) | `recoveryExample.test.tsx`, Audit |
| BUILD-7 | Developers and coding agents tie a change to the task, rule, state owner, acceptance cases and evidence. Record untested paths | [Change brief](development.md#change-brief) | `ruleNumbers.test.ts`, Eye |
| BUILD-8 | Define the target, what survives an interruption and how to resume. Verify the resulting state in the right context | [Interruptions and return](platforms.md#interruptions-and-return) | Eye |

## Screens

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| SCREEN-1 | A header has, from left to right: the way back or the logo, the title, the state of the app, the actions of the page, the assistant, and the menu ⋮ last | [The frame](screens.md#the-frame) | Eye |
| SCREEN-2 | The header offers the user guide and "Log out" in ⋮, and "Settings" there or beside it, except on a phone with a project photo open, where only "Settings" remains of the three | [Where things live](screens.md#where-things-live) | `AppNav.test.tsx`, `CreationEditor.test.tsx`, `TopBar.test.tsx`, Eye |
| SCREEN-3 | Put creation and import in the header, name the import destination and fill only the main action, "New project" on Projects and "Import" in a project or the library | [Importing photos](screens.md#importing-photos) | `Library.test.tsx`, `ProjectIndex.test.tsx`, `projectImport.test.tsx`, Eye |
| SCREEN-4 | The number of chosen photos and what is done with them stand together: beside the number on a desktop, in a bar that takes the place of the navigation on a phone. The specifications `adaptive-layout` and `mobile-photo-workflow` demand this | [Where things live](screens.md#where-things-live) | Eye |
| SCREEN-5 | In a project, stars, pick, reject and colour label stay reachable below the photo and below the grid as panels change width | [Project](screens.md#project) | `CullingBar.test.tsx`, Eye |
| SCREEN-6 | Controls on a photo have fixed corners: zoom at the bottom right, shared in the header for a phone comparison and on the last photo for a desktop comparison, before and after at the top right, the histogram at the bottom left, or above the tools while a computer shows them. Nothing else lies on a photo that is worked on | [Project](screens.md#project) | `CompareDialog.test.tsx`, Eye |
| SCREEN-7 | Which photo of how many is open stands below the photo on a desktop and in the header on a phone, as "4 of 23" | [Where things live](screens.md#where-things-live) | Eye |
| SCREEN-8 | On a phone, a panel leaves the photo visible, in the same place for every panel: above it, or beside it on a phone on its side | [Project](screens.md#project) | Eye |
| SCREEN-9 | The panels beside a photo can be collapsed and resized with the mouse or keyboard. This device remembers the choice. A focused divider keeps the arrow keys even at a limit or when collapsed. The photo and selection stay put | [Panels](interactions.md#panels) | `toolKeys.test.tsx`, Eye |
| SCREEN-10 | What stays in sight at an edge of a panel covers at most a quarter of its height, and is never the only content in sight. If the panel is too low for it, it scrolls with the rest, and a button in the title leads there: `PanelBar.tsx` | [Panel](components.md#panel) | `PanelBar.test.tsx` |
| SCREEN-11 | On a phone, the social media image preview, all five ratios, background colours and main action fit together in both orientations. With large letters the whole sheet can scroll | [Social media image](screens.md#social-media-image) | `SocialMediaExportModal.test.tsx`, Audit |
| SCREEN-12 | A draft keeps its page, Undo, Redo and page controls usable when notices, the assistant or large text leave little room. Tiny or covered items can be chosen by name. Export is first in the phone menu for a draft with media | [Draft editor](screens.md#draft-editor) | `CreationEditor.test.tsx`, `BookEditor.test.tsx`, `FilmEditor.test.tsx`, Eye |
| SCREEN-13 | Wait for the chosen server to confirm login or first account setup before offering any fields. Say what is being checked and offer a retry if it fails | [Logging in](screens.md#logging-in) | `accounts.test.tsx`, Eye |
| SCREEN-14 | Draft tiles follow the space and text size. On a phone with large text use one column, give the name two lines and keep the menu clear of the details | [Draft list](screens.md#draft-list) | `Creations.test.tsx`, Eye |

## Frame of a page

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| LAY-1 | `useCompactLayout` alone decides between phone, phone on its side and desktop. How many columns, words or controls fit depends on the room in their own grid or bar. A width in a style is in `rem`, so that large letters get the layout with more room for them | [Layout](patterns.md#layout) | `useCompactLayout.test.ts`, `VisitorPage.test.tsx`, `CullingBar.test.tsx`, `TopBar.test.tsx`, Eye |
| LAY-2 | A page is header, content and navigation. Only the content scrolls | [Layout](patterns.md#layout) | `ProjectIndex.test.tsx`, Eye |
| LAY-3 | Content lies in `.page` and begins with `PageTitle.tsx`. On a phone the title appears once in the header. No page sets a width, an edge or the size of its title itself | [Layout](patterns.md#layout) | `rules.test.ts`, `ProjectIndex.test.tsx`, `things.test.tsx`, `Share.test.tsx` |
| LAY-4 | Every page belongs to a place of the navigation, which marks it. The title of a page is its name there, on every device | [Layout](patterns.md#layout) | `AppNav.test.tsx`, `rules.test.ts` |
| LAY-5 | There is always a way back: the navigation on a desktop, the arrow back on a phone | [Layout](patterns.md#layout) | `AppNav.test.tsx` |
| LAY-6 | Nothing scrolls sideways, except strips that are made for it | [Layout](patterns.md#layout) | Audit |
| LAY-7 | Nothing lies under the notch or the home indicator | [Layout](patterns.md#layout) | Eye |
| LAY-8 | The most important action on a phone is at the bottom, in reach of the thumb | [Layout](patterns.md#layout) | Eye |
| LAY-9 | The same function has the same name, the same icon and the same place in its row on every device and every page | [Layout](patterns.md#layout) | Eye |
| LAY-10 | Centre an empty or loading view below the title when it fits. Otherwise allow scrolling from its beginning to its last action, including at 200 % text | [Keep the way back in reach](recovery.md#keep-the-way-back-in-reach) | Eye |
| LAY-11 | Keep back or logo, title and actions in one row. Give the project name room before adding words to buttons. Show the full page title on a phone, using a second line only when needed. At 15 rem or less, use up to three lines within the existing row. Shorten longer names with an ellipsis. If the chat or a status message leaves too little room, controls wrap before the title disappears | [Header](components.md#header) | `AppNav.test.tsx`, `TopBar.test.tsx`, Eye |
| LAY-12 | On a phone, the header has at most three round action buttons beside the navigation, including the menu. The menu comes last and holds the remaining actions | [Header](components.md#header) | Eye |
| LAY-13 | With the assistant open, a page fits in half the width at 1024 px or the upper half of a phone, and photos keep at least half the usable width of a desktop project by default | [Layout](patterns.md#layout) | `panelFit.test.ts`, Eye |
| LAY-14 | A page fits at 360, 390, 844×390, 1024 and 1440 px, and with text at 200 % | [Checklist](README.md#checklist) | Audit |
| LAY-15 | A section of a page, dialog, card or panel is `Section.tsx`: the title, `h2` in `text-title2` on a page and else `h3` in `text-subhead`, one sentence directly below it, then the controls as wide as the section. A line and 24 px stand above every section but the first, except on a page, and a section in a section is a subtitle without a line | [Section](components.md#section) | `settingsForms.test.ts`, `formBlocks.test.tsx`, `structure.test.ts` |
| LAY-16 | Use `PanelSection.tsx` beside a photo, `QuickFixGroup.tsx` for editing tools and `Disclosure.tsx` elsewhere. The arrow is on the left of a summary at least 44 px high. Within a frame use `bare` (LIST-3) | [Panel](components.md#panel) | `settingsForms.test.ts`, `formBlocks.test.tsx`, `structure.test.ts` |
| LAY-17 | An area keeps its height and its place when something in it is chosen, switched or finished. What comes and goes has its room reserved, floats, or stands at the end, and the button that was pressed stays under the pointer. News above the page (FB-9) comes with the next page, except when it changes what the user may do now or is about the safety of the account | [What stays in place](patterns.md#what-stays-in-place) | Eye |
| LAY-18 | Between a page and a control are at most three levels: a part, a section, and "More". The tab "Edit" is the place of the tools and no level: what somebody opens inside it counts. What needs a fourth is a view or a dialog of its own | [Levels of a view](patterns.md#levels-of-a-view) | Eye |
| LAY-19 | A function has one button in a view. Its key and the menu of a right-click are shortcuts to it, and a second button for the same thing is left out. Three exceptions: "Clear filters" in an empty result (FB-12) beside "Clear all" (FORM-10), "Undo" in the notice (UNDO-1) beside the button for undo, and "×" beside "Cancel" in a dialog (DLG-6) | [One place for one thing](patterns.md#one-place-for-one-thing) | Eye |
| LAY-20 | What is compared stands in sight together, on every size of LAY-14. If there is too little room, it gets smaller or shows less, and the rest is in a large view of one | [Layout](patterns.md#layout) | `wheelLayout.test.ts`, Eye |
| LAY-21 | What somebody opens in a panel scrolls into sight, no further than needed; if it is taller than the panel, its title stands at the top. It jumps there if less motion is wanted | [Sections in a panel](components.md#panel) | `openGroups.test.tsx` |

## Navigation

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| NAV-1 | The navigation has 3 to 5 places, always the same, each with icon and word. They change the place and do nothing else | [Navigation](components.md#navigation) | Eye |
| NAV-2 | The current place is marked for the eye and with `aria-current="page"` | [Navigation](components.md#navigation) | Eye |
| NAV-3 | The navigation is in the header on a desktop, at the bottom on a phone, and on the left on a phone on its side. Leave room for whole words in the side rail | [Navigation](components.md#navigation) | Audit, Eye |
| NAV-4 | Pages below a place are a second row on a desktop, always all of them and in the same order. On a phone they are in the menu | [Navigation](components.md#navigation) | Eye |
| NAV-5 | What opens a page is a link. A button never only goes somewhere, and a link never does something | [Button](components.md#button) | Eye |
| NAV-6 | An address that does not exist says so, and offers a way on | [Feedback](patterns.md#feedback) | `NotFound.test.tsx` |
| NAV-7 | The parts of a long dialog have jump marks, `SectionNav.tsx`: they scroll to a part and mark the one that is read with `aria-current="true"`. Every part stays on the one page | [Navigation](components.md#navigation) | `GeneralSettingsDialog.test.tsx`, `settingsForms.test.ts` |
| NAV-8 | A grid keeps the top photo in sight when the layout changes and shows the last photo seen on return from the viewer, as specified in `photo-grid` | [Returning to photos](designing.md#choose-a-place) | `gridPlace.test.tsx` |

## Buttons

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| BTN-1 | A view has at most one filled button, for its main action | [Button](components.md#button) | `phoneLibrary.test.tsx`, Eye |
| BTN-2 | Every button is one of the shared ones, with exactly one role. None is put together from single classes, and a button without words is `.icon-button` | [Button](components.md#button) | `rules.test.ts`, `buttonsAndDialogs.test.ts` |
| BTN-3 | Something destructive is never the filled main button, and moving to the trash is never filled. The filled red button is only the last step of deleting for good, in the footer of a dialog | [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| BTN-4 | The label is a verb with its object, and keeps the verb when there is little room: "Create project", "Turn left". Not "OK", "Yes" or "Left" | [Button](components.md#button) | Eye |
| BTN-5 | While it works, a button is disabled and says so: "Creating…" | [Button](components.md#button) | Eye |
| BTN-6 | A button that cannot be used says why, in its `title` or in a line beside it | [Button](components.md#button) | Eye |
| BTN-7 | Buttons side by side are equally high: 44 px for fingers and in dialogs, 36 px in bars for a mouse | [Button](components.md#button) | Audit |
| BTN-8 | Show the word on the button. Familiar icons for back, close, more, turn and zoom can stand alone. Only the header (LAY-11, LAY-12), filters (BTN-10) and the project pairs Copy and Paste or Pick and Reject may drop words to fit. Keep the name in `aria-label` and `title`, including the shortcut in the title (KEY-5) or the reason when disabled (BTN-6) | [Icons](foundations.md#icons) | `iconButtons.test.ts`, `QuickFixPanel.test.tsx`, `CullingBar.test.tsx`, `CompareDialog.test.tsx`, `PhotoMenu.test.tsx`, Eye |
| BTN-9 | A toggle button keeps its name and size. Its `aria-pressed` state drives the visible mark independently of keyboard focus | [One action per target](controls.md#one-action-per-target) | `together.test.tsx`, Eye |
| BTN-10 | The button for filters always has its icon and, where there is room, the word "Filters" | [Button](components.md#button) | Eye |
| BTN-11 | The action of a section, a card or a panel is never filled, also if it is the most important one there. A form in a section has "Cancel" on the left and the action on its right, and deleting there is quiet red after a warning that asks | [Button](components.md#button) | `settingsForms.test.ts` |
| BTN-12 | A button in news above the page is never filled: the answer is outlined, a second choice is plain, and none does what "×" does | [News above the page](components.md#news-above-the-page) | `buttonsAndDialogs.test.ts` |
| BTN-13 | Where no dialog asks, deleting for good asks in place with `DeleteQuestion.tsx`: a warning with "Keep" on the left, which has the focus, and the deleting on its right, not filled | [Question in a panel](components.md#popover) | `DeleteQuestion.test.tsx`, `VisitorPage.test.tsx`, `GalleryPage.test.tsx` |

## Menus

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| MENU-1 | Related commands form groups with frequent actions first. Mark removals and deletions with `danger` for the last group, with the bin for deletion | [A flat menu](controls.md#a-flat-menu) | `menus.test.tsx`, `TopBar.test.tsx`, Eye |
| MENU-2 | Omit unusable menu entries and empty groups. If the last command disappears, close the menu | [A flat menu](controls.md#a-flat-menu) | `OverflowMenu.test.tsx`, `ContextMenu.test.tsx` |
| MENU-3 | A menu entry that asks for more in a dialog or form ends with "…" in both its text and accessible name, even in **More** on a phone. A short action button can omit it | [Menu](components.md#menu) | `Library.test.tsx`, `PhotoViewer.test.tsx`, `TopBar.test.tsx` |
| MENU-4 | An entry names its key, but only if the key works at this moment | [Menu](components.md#menu) | Eye |
| MENU-5 | A menu never opens another menu. Above about 12 entries, regroup by task and look for a better place | [A flat menu](controls.md#a-flat-menu) | `AppMenu.test.tsx`, Eye |
| MENU-6 | A project has three menus, and every entry is in the one it belongs to: **Share** makes something out of the photos, **Actions** changes the chosen photos, **⋮** has the project and the application | [Menu](components.md#menu) | Eye |
| MENU-7 | The menu of a right-click is never the only way: whatever is in it is also in a bar, a menu or a dialog that can be seen | [Menu](components.md#menu) | Eye |
| MENU-8 | The menu of a right-click is for the whole selection if the photo is part of it, and its title says so | [Menu](components.md#menu) | Eye |
| MENU-9 | The browser keeps its own menu in fields, on selected text, and with Shift | [Menu](components.md#menu) | Eye |
| MENU-10 | Use `OverflowMenu.tsx` or `ContextMenu.tsx`. Arrow keys move among commands and Escape returns focus. Down and Up on the menu button open at the first and last command | [Check the path](controls.md#check-the-path) | `menus.test.tsx`, `OverflowMenu.test.tsx`, `ContextMenu.test.tsx` |
| MENU-11 | The three dots always open a menu. Their button is called "More actions" on a page, and "Actions for {name}" at a row or a tile | [Menu](components.md#menu) | `buttonsAndDialogs.test.ts` |
| MENU-12 | One command has one target across the row. A hint, icon, shortcut or checked indicator adds no second button or focus stop. Fields belong in a form | [A flat menu](controls.md#a-flat-menu) | `menus.test.tsx`, `controlExample.test.tsx` |

## Choosing photos

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| SEL-1 | In desktop grids Ctrl toggles, Shift selects a range and Ctrl + A selects all when available. Escape reduces a multiple selection to one photo in a project and ends selection in the library and trash | [Choosing](patterns.md#choosing) | `editSeveral.test.tsx`, `Library.test.tsx`, `Trash.test.tsx`, Eye |
| SEL-2 | A right-click outside the selection replaces it in a project. In the library the menu acts on that photo alone and keeps the selection, as specified in `context-menus` | [Choosing](patterns.md#choosing) | `Library.test.tsx`, Eye |
| SEL-3 | On a phone, "Select" or holding a photo starts choosing, a tap chooses, "Done" ends. The photos stay where they are | [Choosing](patterns.md#choosing) | Eye |
| SEL-4 | A selected photo has a border in `--primary` and the tick of `SelectMark.tsx`, not only a colour | [Selection](components.md#selection) | `states.test.ts` |
| SEL-5 | The number of chosen photos is always visible and is read out | [Choosing](patterns.md#choosing) | `SelectedPhotos.test.tsx`, Eye |
| SEL-6 | An action says what it works on, for example "Export 12 photos". Actions requiring a selection are hidden or disabled without one | [Choosing](patterns.md#choosing) | `TopBar.test.tsx`, Eye |
| SEL-7 | Actions for chosen photos are 3 to 5 with icon and name, deleting is last, and everything else is in **More** before deleting | [Action bar](components.md#action-bar) | `ActionBar.test.tsx`, `Library.test.tsx` |
| SEL-8 | The word is "selected", and the number is written "12 selected", on every page and also for a visitor. Not "marked" and not "chosen" | [Choosing](patterns.md#choosing) | `states.test.ts` |
| SEL-9 | The marks, announced count and action agree on the selection, also after a failure. Only offer Undo for files known to have changed. Where an action uses a different set, name its scope as specified in `adaptive-layout` | [Check the target](agents.md#check-the-target) | `Library.test.tsx`, `TopBar.test.tsx`, Eye |

## Dialogs

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| DLG-1 | A dialog is only used where nothing quieter fits: a value is changed in place, what happened is a notice, an error stands where it happened, a long task is a page | [Dialogs](patterns.md#dialogs) | Eye |
| DLG-2 | Use one dialog at a time. The assistant may open Settings over a dialog or go to a part of Settings already open, as specified in `chat-assistant` | [Dialogs](patterns.md#dialogs) | `besideDialogs.test.tsx`, Eye |
| DLG-3 | Avoid unsolicited dialogs at launch. Ask for phone analysis once at the eligible decision point, including an unanswered migration | [Dialogs](patterns.md#dialogs) | `phoneConsent.test.tsx`, Eye |
| DLG-4 | If closing a dialog or the application window would lose work, keep it or ask before closing | [Dialogs](patterns.md#dialogs) | `test_window_close.py`, `ImportStatus.test.tsx`, `outbox.test.ts`, Eye |
| DLG-5 | A dialog is `ModalShell.tsx` for a task with buttons at the end, or `OverlayDialog` for what is looked up or changed without "Save". Both are a sheet at the bottom on a phone | [Dialog](components.md#dialog) | Eye |
| DLG-6 | The header has the title and "×", which `DialogHeader.tsx` brings for every dialog. The footer has "Cancel" on the left and the action on its right. The word for not doing it is "Cancel" | [Dialog](components.md#dialog) | Eye, `buttonsAndDialogs.test.ts` |
| DLG-7 | Escape, "×" and the standard "Cancel", "Close" or "Done" button close a dialog unless it is busy. The focus goes in, and back to the button that opened it. Beside the assistant, Escape closes only what has the focus | [Dialog](components.md#dialog) | `together.test.tsx`, `ModalShell.test.tsx` |
| DLG-8 | Enter sends the form of a dialog | [Dialog](components.md#dialog) | Eye |
| DLG-9 | Many settings are parts with a row that leads to them. What is for the whole server is a part of its own, which only its owner sees | [Dialogs](patterns.md#dialogs) | `GeneralSettingsDialog.test.tsx` |
| DLG-10 | A dialog that saves itself ends with "Done" alone. "Done" is outlined and never filled, there is no "Cancel" beside it, and no two buttons do the same | [Dialog](components.md#dialog) | `ModalShell.test.tsx`, `buttonsAndDialogs.test.ts` |
| DLG-11 | A view that fills the window and is opened from a grid goes back with an arrow at the top left. What plays by itself ends with "Close" among its controls | [Views that fill the window](screens.md#views-that-fill-the-window) | Eye |
| DLG-12 | The assistant is in reach beside every dialog, and what was entered stays. Only a question before something is lost (`danger`) and a dialog of the chat itself (`ofAssistant`) cover it | [Assistant](components.md#assistant) | `besideDialogs.test.tsx` |

## Deleting and undoing

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| UNDO-1 | A direct, reversible action such as an edit, rating or move to the trash happens at once and offers "Undo" | [Deleting and undoing](patterns.md#deleting-and-undoing) | `Library.test.tsx`, Eye |
| UNDO-2 | Before an irreversible action, say what will be lost and ask for confirmation in a dialog or, for a single item in a panel or dialog, beside that item (BTN-13) | [Deleting and undoing](patterns.md#deleting-and-undoing) | Eye |
| UNDO-3 | What cannot be undone and is large, such as a project, also asks for its name | [Deleting and undoing](patterns.md#deleting-and-undoing) | Eye |
| UNDO-4 | "Cancel" is always the way out, and never the highlighted button | [Deleting and undoing](patterns.md#deleting-and-undoing) | Eye |
| UNDO-5 | `Ctrl+Z` takes back the last step, and closes the notice about it | [Notice](components.md#notice) | Eye |

## Feedback

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| FB-1 | Every press is visible at once, below 100 ms | [Feedback](patterns.md#feedback) | Eye |
| FB-2 | What takes longer than about a second shows progress. What takes longer than about ten can be cancelled or goes on in the background | [Feedback](patterns.md#feedback) | Eye |
| FB-3 | Progress of known length is a bar, `<progress>`, with the numbers below it. Of unknown length it is a word, and a number that rises if it takes longer than some seconds. There is no spinner | [Progress](components.md#progress) | `states.test.ts` |
| FB-4 | Content that arrives has its room before it is there, as a quiet shape of the same size. Nothing jumps | [Progress](components.md#progress) | Eye |
| FB-5 | A long task has one fixed place, in the header of every page, so that the user can go on. What it shows there covers no control | [Progress](components.md#progress) | Eye |
| FB-6 | A notice is one sentence at the bottom about what just happened. It leaves by itself, never holds the only way to something important, and never covers controls: a bar at the bottom has `data-keep-clear`, and the notice stands above it | [Notice](components.md#notice) | `NoticeBar.test.tsx` |
| FB-7 | A failure has a sign, stays until it is closed, and offers "Try again" if that can help | [Notice](components.md#notice) | `NoticeBar.test.tsx` |
| FB-8 | A message stays where it belongs: in the form, dialog or panel. Its text says what kind it is, not only its colour | [Message](components.md#message) | Eye |
| FB-9 | What waits for an answer stands above the page, takes its height from the page, at most 45 % of the window, covers nothing, and can always be closed. If it can wait, it comes with the next page; what is about the safety of the account comes at once (LAY-17) | [News above the page](components.md#news-above-the-page) | Eye |
| FB-10 | News that somebody else has caused is announced where the user is, on every page, until the user has seen the current items or confirmed the news | [Feedback](patterns.md#feedback) | `AppNav.test.tsx`, `GeneralSettingsDialog.test.tsx`, `accounts.test.tsx` |
| FB-11 | The alerts of the browser are not used | [Feedback](patterns.md#feedback) | `rules.test.ts` |
| FB-12 | An empty page has an icon, a title, one sentence what it is for, and the first step. When filters hide everything, `NoResults.tsx` offers "Clear filters" | [Empty page](components.md#empty-page) | `states.test.ts`, Eye |
| FB-13 | What only hides something that goes on says so in words, and never looks like the control that stops it | [Progress](components.md#progress) | Eye |
| FB-14 | A page or list that loads shows grey shapes of its content where they are known. Otherwise it is one sentence, "Loading the galleries…", from `Loading.tsx`, in the place of the content | [Progress](components.md#progress) | `states.test.ts` |
| FB-15 | A short fact is a `.badge`: plain on the page, `.badge--photo` on a photo, `.badge--ai` for a suggestion, `.badge--news` for what nobody has looked at. A number at a button is `CountBadge`. Whether something is on, off or connected is a `StateSign` | [Badge](components.md#badge) | `states.test.ts` |
| FB-16 | Content that could not be loaded says so in its place with `LoadFailed.tsx`: what is missing, and "Try again". Until the request ends, show "Trying again…" and prevent a second attempt | [Message](components.md#message) | `loadFailed.test.tsx` |
| FB-17 | Work at one place, such as a part of a photo, says there what happens, with "Cancel". The place stays marked until the result is there, and the message does not cover it. It is said only once, not in a panel as well | [Progress](components.md#progress) | `PhotoToolOverlay.test.tsx`, `besidePlace.test.ts` |
| FB-18 | What waits for the network is never shown as empty. In its place stands "No connection", and that it loads by itself later: `NoConnection.tsx`, which `Loading.tsx` shows by itself. What is already loaded stays in sight | [Progress](components.md#progress) | `noConnection.test.tsx`, `states.test.ts` |
| FB-19 | When everything is hidden or archived, say where the entries are. Offer a temporary view or a link to the archive. Showing the entries leaves their saved state unchanged | [Hidden and archived items](screens.md#hidden-and-archived-items) | `things.test.tsx`, `ProjectIndex.test.tsx` |
| FB-20 | An empty search names the collection and distinguishes a provisional result from a complete one. Announce the message as a status and keep the actions outside it | [Decide what to show](recovery.md#decide-what-to-show) | `NoResults.test.tsx`, `openLargeProject.test.tsx` |
| FB-21 | Keep earlier rows, selection and position if a later page fails. Stop automatic paging until the user retries that page | [Decide what to show](recovery.md#decide-what-to-show) | `things.test.tsx`, `Trash.test.tsx`, Eye |

## Sending and saving

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| SAVE-1 | The result of a press is there at once: the star is set, the message is in the chat, the field is empty | [Sending and saving](patterns.md#sending-and-saving) | `agent.test.tsx` |
| SAVE-2 | Nobody has to wait for saving. On its way it shows nothing, or a quiet word | [Sending and saving](patterns.md#sending-and-saving) | Eye |
| SAVE-3 | Nothing is ever lost. After an error, what was written, chosen or selected is still there | [Sending and saving](patterns.md#sending-and-saving) | `Library.test.tsx`, `agent.test.tsx` |
| SAVE-4 | Nothing fails silently, and nothing only in the console | [Sending and saving](patterns.md#sending-and-saving) | Eye |
| SAVE-5 | Without a connection, report a failed change at once. Only changes explicitly kept for later delivery (SAVE-9) may wait to be sent | [Sending and saving](patterns.md#sending-and-saving) | `queryClient.test.tsx`, `outbox.test.ts` |
| SAVE-6 | An error says in words what did not work, why, and what helps. Never a code alone, never the text of the browser, never blame | [Sending and saving](patterns.md#sending-and-saving) | `send.test.ts`, `rules.test.ts` |
| SAVE-7 | Changes save themselves. "Save" is only for forms that are sent as a whole; elsewhere the last button is "Done", and the state of saving is visible | [Sending and saving](patterns.md#sending-and-saving) | `ProjectSettingsDialog.test.tsx` |
| SAVE-8 | The interface waits for the server only with what cannot be taken back, costs money or time, or goes to other people | [Sending and saving](patterns.md#sending-and-saving) | Eye |
| SAVE-9 | Edits, ratings, colour labels and picks go through `shared/saving/outbox.ts`, survive a reload and retry automatically until confirmed or refused, as specified in `photo-adjustments` | [State of saving](components.md#state-of-saving) | `outbox.test.ts` |
| SAVE-10 | Keep one submitted decision stable until it finishes. For repeated work, keep a newer draft and its focus separate from the pending submission | [Sending and saving](patterns.md#sending-and-saving) | `VersionsTool.test.tsx`, `Galleries.test.tsx`, `VisitorPage.test.tsx`, `Creations.test.tsx` |

## Photos

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| PHOTO-1 | Around a photo there is nothing bright or colourful. The ground of a photo that is edited is a gray without colour | [Photos](patterns.md#photos) | Eye |
| PHOTO-2 | Nothing covers a photo without need. "Only the photo" hides the bars and tools. Keep a way to show them again | [Photos](patterns.md#photos) | Eye |
| PHOTO-3 | While a sharper version loads, the smaller one stays visible, and its room is reserved | [Photos](patterns.md#photos) | Eye |
| PHOTO-4 | Text and icons on a photo are white on `--photo-control`. Without it, no text is put on a photo | [On photos](foundations.md#on-photos) | `designSystem.test.ts` |
| PHOTO-5 | An open photo has square corners | [Shapes](foundations.md#shapes) | Eye |
| PHOTO-6 | On a tile, the type is at the top left, the rating at the bottom left, and the mark for choosing at the top right | [Cards and tiles](components.md#cards-and-tiles) | Eye |
| PHOTO-7 | A photo that could not be read shows a sign and words, never an empty area | [Cards and tiles](components.md#cards-and-tiles) | Eye |
| PHOTO-8 | Stars, pick, reject and colour label stand in this order everywhere | [Controls on photos](components.md#controls-on-photos) | Eye |
| PHOTO-9 | The same version looks and works the same wherever it is opened. The library identifies the original and leads to each project’s version. Working views use the same neutral ground | [Photos](patterns.md#photos) | `PhotoViewer.test.tsx`, `CompareDialog.test.tsx`, Eye |
| PHOTO-10 | In a strip of photos, at least two are in sight on each side of the open one, as far as there is room. The strip moves only as far as that needs, so that a click in it does not take the next photo away from under the pointer | [Photos](patterns.md#photos) | Eye |
| PHOTO-11 | At 100 %, one pixel of the photo is exactly one pixel of the screen, also on a screen with 1.5 or 2 pixels per point | [Photos](patterns.md#photos) | `photoPixels.test.ts` |
| PHOTO-12 | The first view of a shared gallery lets visitors open a photo without scrolling and shows a single photo in full, as specified in `shared-galleries` | [Shared gallery for visitors](screens.md#shared-gallery-for-visitors) | `VisitorPage.test.tsx`, Audit, Eye |

## Mouse, finger and keys

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| INPUT-1 | No gesture, hover, right-click or key is the only way to a function. Each also has a button that can be seen | [Three ways in](interactions.md#three-ways-in) | Eye |
| INPUT-2 | A desktop project grid selects on click and opens on double click or Enter. In the library and trash, and on a phone, a click or tap opens a photo until selection starts | [A photo in a grid](interactions.md#a-photo-in-a-grid) | `editSeveral.test.tsx`, `Library.test.tsx`, `Trash.test.tsx`, Eye |
| INPUT-3 | Holding a finger on a photo in a grid selects it at any screen width and never opens a menu there, as specified in `context-menus` | [A photo in a grid](interactions.md#a-photo-in-a-grid) | `projectGridMenu.test.tsx`, `Library.test.tsx`, Eye |
| INPUT-4 | An open photo answers the same everywhere: zoom buttons and keys use the same step, wheel and pinch zoom at their place, a drag or the direction controls move a zoomed photo, a double click or two taps go closer and back, a swipe or the arrow keys lead to the next photo | [An open photo](interactions.md#an-open-photo) | `ZoomControls.test.tsx`, `ZoomablePhoto.test.tsx`, `CompareDialog.test.tsx`, Eye |
| INPUT-5 | One tap on an open photo hides the controls, and one more brings them back. In a project and the library there is a button for both steps, also on a phone. F does the same | [An open photo](interactions.md#an-open-photo) | `ZoomControls.test.tsx`, Eye |
| INPUT-6 | Escape and Android Back leave one visible step at a time, the innermost first, as specified for Back in `mobile-app` | [Three ways in](interactions.md#three-ways-in) | `back.test.tsx`, `firstPage.test.tsx`, Eye |
| INPUT-7 | Page shortcuts work wherever focus is except while typing or while a dialog or menu is open, and Delete also leaves photos in place while a field or slider has focus or a tool is active on the photo | [Keys](interactions.md#keys) | `toolKeys.test.tsx`, `CompareButton.test.tsx`, Eye |
| INPUT-8 | While files are dragged over a page that takes them, the whole page says what a drop will do. There is always a button that does the same | [Files from the computer](interactions.md#files-from-the-computer) | Eye |
| INPUT-9 | Handles and repair marks on a photo have a target of at least 44 × 44 px, and anything draggable can be focused and moved with the arrow keys | [Tools on the photo](interactions.md#tools-on-the-photo) | Eye |

## Editing a photo

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| EDIT-1 | A slider has its label on the left and its value on the right. A scale with a middle rests there and shows a sign | [A slider](interactions.md#a-slider) | Eye |
| EDIT-2 | The photo follows a slider while it moves | [A slider](interactions.md#a-slider) | Eye |
| EDIT-3 | A changed value is bold and has its reset beside it. A double click on the slider resets it as well | [A slider](interactions.md#a-slider) | Eye |
| EDIT-4 | Enter saves a typed value, limited to the ends of the scale, and Escape discards it without leaving the tool | [A slider](interactions.md#a-slider) | `QuickFixSlider.test.tsx`, `toolKeys.test.tsx` |
| EDIT-5 | One movement of a slider is one step for undo, however long it takes | [A slider](interactions.md#a-slider) | Eye |
| EDIT-6 | After a slider was moved or a choice was made with the mouse or a finger, the keys belong to the photos again. A slider or a group reached with Tab keeps the arrow keys | [Keys](interactions.md#keys) | Eye |
| EDIT-7 | The tools stand in seven parts, in the order of the work, the same on every device and for every photo. The first of each part is open, the rare ones closed, and what the user opened stays open. A tool that changed something is marked | [Order](interactions.md#order) | Eye |
| EDIT-8 | A changed tool has a reset beside its title, including Looks, and a layer has one beside its name for its values alone | [A slider](interactions.md#a-slider) | `QuickFixPanel.test.tsx`, `LayersTool.test.tsx` |
| EDIT-9 | A tool on the photo is started by a button that stays pressed, shows what the pointer will do, leaves the pointer and the keys nothing else to do meanwhile, and ends with Escape or the same button. Only one is on at a time, and its controls are in sight | [Tools on the photo](interactions.md#tools-on-the-photo) | Eye |
| EDIT-10 | `Ctrl+Z` takes back the last step, whatever it was, and a notice says what it was | [Undo, copy, compare](interactions.md#undo-copy-compare) | Eye |
| EDIT-11 | Nothing inside an edit asks before it deletes, because every step can be taken back | [Undo, copy, compare](interactions.md#undo-copy-compare) | Eye |
| EDIT-12 | Edits can be copied from one photo to all chosen ones, as one step | [Undo, copy, compare](interactions.md#undo-copy-compare) | Eye |
| EDIT-13 | "Auto" changes what it stands beside, also in place of own values, and says so with "Undo" if the photo jumps. "All corrections" leaves an own crop. What is not certain is left out and said | [Auto](interactions.md#auto) | `useAutoAdjust.test.tsx`, `editSeveral.test.tsx` |
| EDIT-14 | A part of the edits begins at its top when it or the photo changes, and nothing moves while a tool starts, ends or gets other words | [Order](interactions.md#order) | `QuickFixPanel.test.tsx` |
| EDIT-15 | Resetting a tool sets its values back and never changes the mode the user chose, such as black and white | [A slider](interactions.md#a-slider) | `colorOrGray.test.ts`, Eye |
| EDIT-16 | What is hidden does not act, or the panel says that it does. A control that cannot do what its name says is disabled, with the reason | [Order](interactions.md#order) | Eye |
| EDIT-17 | A control shows what the photo has now, also if a look brought it. Moving it changes exactly that, and what the photo does not have gets no control | [A slider](interactions.md#a-slider) | `GrainFilms.test.tsx` |
| EDIT-18 | With large text, a fixed bar never takes the room of the tools: at least two controls stay visible above it, or it scrolls along | [Tools on the photo](interactions.md#tools-on-the-photo) | `QuickFixPanel.test.tsx` |
| EDIT-19 | A tool with "Done" gives the keyboard to what lies on the photo when it starts, and to the button that starts it again when it ends. It never takes it from another control | [Tools on the photo](interactions.md#tools-on-the-photo) | `QuickFixPanel.test.tsx` |
| EDIT-20 | The panel shows which photos will change before an edit. Only "Edit all" extends an adjustment beyond the open photo, and resetting several names the count, as specified in `photo-adjustments` | [Exposure in a project](designing.md#exposure-in-a-project) | `QuickFixPanel.test.tsx`, `editSeveral.test.tsx` |

## Layers and masks

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| LAYER-1 | On a wide screen the list stays above the tools as they scroll. On a phone the list is in the last part, "Layers". With a layer chosen, "Mask" comes first and both tabs are in sight without scrolling | [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx`, Eye |
| LAYER-2 | The list has one row for each layer, the top one first, and "Photo" last. A row shows whether the layer counts, its name and its opacity, and a click on the name chooses it | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-3 | It is always said what the sliders change: the panel names the chosen layer, and one press leads back to the whole photo. What does not work on a layer is not offered there | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-4 | The mask can be seen on the photo while it is made, and can be shown and hidden at any time with one press and with a key | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-5 | Painting and erasing are two states of one brush, and it never does the opposite of what is chosen. Size, soft edge and strength can be changed with the photo in sight. Keys for size and soft edge also work while another part of the layer is open. Brackets typed with AltGr resize the brush in masks and repairs | [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx`, `PhotoToolOverlay.test.tsx`, `toolKeys.test.tsx`, Eye |
| LAYER-6 | A new layer is chosen at once, its tool is on, and its mask is shown | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-7 | Layers save automatically and allow undo and copying as specified in `photo-layers`, and resetting a layer's values keeps its mask and place in the list | [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx`, `editSeveral.test.tsx`, Eye |
| LAYER-8 | What a layer cannot have more of is said before the limit is reached | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-9 | The photo is the foundation of the list and not a layer: a real picture in color, a stronger area, always last, without handle, eye and menu | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-10 | A new layer begins with the question what to edit. Each answer has a word and a short explanation | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-11 | Nothing below the layers moves when another layer, tool or mask is chosen. The area of the tools has a constant height, and what does not fit is under "More" | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-12 | What to do on the photo is said on the photo, until it has been done once | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-13 | At 1440 × 900, at least 45 % of the panel for editing is left to the mask or to the sliders of the chosen layer, while the list stays in sight | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-14 | Trying a tool changes nothing. What was not used is gone when the tool ends | [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx` |
| LAYER-15 | What belongs to the layer and what belongs to the tool stand apart, and the names say which is which | [Layers and masks](interactions.md#layers-and-masks) | Eye |
| LAYER-16 | Templates are under New layer. Local tools wait for the first gesture and say what to do. Optional photo effects start hidden and apply at once with the layer opacity in sight | [Layers and masks](interactions.md#layers-and-masks) | `LayersTool.test.tsx` |

## Suggestions of the AI

AI-7 follows the [ai-photos specification](../../openspec/specs/ai-photos/spec.md). AI-9 to AI-13 follow the [chat-assistant specification](../../openspec/specs/chat-assistant/spec.md). AI-11 also follows [interface-language](../../openspec/specs/interface-language/spec.md).

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| AI-1 | AI suggestions have the colour `--ai`, the focus frame of `AiMark.tsx` and a dashed border. User decisions use solid shapes | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | Eye |
| AI-2 | A suggestion never looks like a rating of the user, and disappears once the user has decided | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | Eye |
| AI-3 | Applying a suggestion needs a decision and a way to undo. Distinguish an explicit instruction and an enabled automation with a defined scope | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | `ai.test.tsx`, `phoneConsent.test.tsx`, Eye |
| AI-4 | A suggestion says why. The reasons are closed at first and open with one press | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | Eye |
| AI-5 | When enabled, keep chat in reach beside the work, except during confirmation of a loss. Preserve the active photo and dialog | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | `besideDialogs.test.tsx`, Eye |
| AI-6 | Photo work remains usable without AI. Hide unavailable actions and offer setup only where it can be used | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | Eye |
| AI-7 | Before the AI works on photos, say where they go, how many are involved if known, how long it takes and what it uses up, indicating when estimates are unavailable | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | `ai.test.tsx`, Eye |
| AI-8 | Settings of the AI first show what works already, and with what. What costs extra comes after that and says that it is optional, what it changes, who bills it and what is sent | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | `searchSettings.test.tsx` |
| AI-9 | The chat names the current context and sends the project, open photo and selection that apply to the request, giving the visible viewer precedence | [Context and guidance](agents.md#context-and-guidance) | `agent.test.tsx` |
| AI-10 | A dialog shares its title, current part and failure with the assistant, keeping field values and secrets out of the request | [Context and guidance](agents.md#context-and-guidance) | `besideDialogs.test.tsx` |
| AI-11 | Help uses the full control names in the language of the interface, gives the same shortcuts as `?` for that context (KEY-5) and highlights the steps in order, leaving each press to the user | [Context and guidance](agents.md#context-and-guidance) | `test_agent_tools.py`, `test_translations.py`, `controlNames.test.ts`, `agent.test.tsx` |
| AI-12 | For trash, removal from a project or changes to more than 50 photos, Arciva shows the affected photos and waits for the user to decide before the assistant acts | [Decisions](agents.md#decisions) | `test_agent_tools.py`, `test_agent_orders.py`, `agent.test.tsx` |
| AI-13 | The chat shows progress and Stop, reports what changed and what remains after interruption, and distinguishes Try again, Continue and Undo | [Results and recovery](agents.md#results-and-recovery) | `agent.test.tsx`, `test_agent_orders.py` |

## Trust and control

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| TRUST-1 | Explain access at the point of choice. Distinguish backup, recognition on the server and connected helpers, and transfer to an AI provider | [AI and data](trust.md#ai-and-data) | `things.test.tsx`, `phoneConsent.test.tsx`, Eye |
| TRUST-2 | Before sharing, identify the audience, version, rights and expiry. Explain how to stop access and what cannot be recalled | [Sharing and revocation](trust.md#sharing-and-revocation) | `ShareGalleryDialog.test.tsx`, `test_galleries.py`, Eye |
| TRUST-3 | Interrupt only when useful. Minimise private information in notifications and recheck access on return | [Notifications](trust.md#notifications) | Eye |

## Keyboard and screen readers

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| KEY-1 | Everything works with the keyboard, in the order in which it is seen. What is closed or hidden is `inert`, so that nobody gets lost in it | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | Eye |
| KEY-2 | Escape closes the top level only. Arrow keys move in menus, tabs and grids. Enter confirms | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | Eye |
| KEY-3 | The focus is always visible, as the ring in `--focus`. It is never removed without a replacement | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `rules.test.ts` |
| KEY-4 | The elements of HTML come before `role`. A `div` with `onClick` is not a button | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | Eye |
| KEY-5 | A shortcut is one letter, does nothing while the user writes and appears in its button’s `title`, in `?` and in the guide for the same page, tool and focused control | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `shortcuts.test.ts`, `AppMenu.test.tsx`, `analogTools.test.tsx`, Eye |
| KEY-6 | One letter means the same on every page | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | Eye |
| KEY-7 | Every page has exactly one `h1` in every state. Give subsections their parent heading and place page controls in landmarks. Give images a text alternative, empty only for decoration or fully redundant information | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `NotFound.test.tsx`, `Share.test.tsx`, Eye |
| KEY-8 | Text has a contrast of at least 4.5 to 1 and icons, marks, field outlines, slider tracks and the focus ring at least 3 to 1 against their surroundings | [Colours](foundations.md#colours) | `designSystem.test.ts` |
| KEY-9 | Respect reduced motion even when it changes during use. Reveal controls and selected photos without smooth scrolling and keep the result clear | [Motion](foundations.md#motion) | `Sidebar.test.tsx`, `filmstrip.test.tsx`, Eye |
| KEY-10 | The name of a button for screen readers has the words that are on it, one after the other and in every language | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `namesAndHeadings.test.tsx`, Eye |
| KEY-11 | A heading is at most one level below the one before it | [Keyboard and screen readers](patterns.md#keyboard-and-screen-readers) | `namesAndHeadings.test.tsx`, `NotFound.test.tsx`, `Share.test.tsx`, Eye |
| KEY-12 | Within the active view, a control can be identified by its role, name and group. Its state and the result of using it are available without seeing its colour or position | [Reading the screen](agents.md#reading-the-screen) | `Library.test.tsx`, Eye |
| KEY-13 | Removing a filter puts focus on the next filter or the preceding one at the end. Clearing the last or all returns to the filter button. Typing keeps focus in the search | [Active filters](components.md#active-filters) | `ActiveFilters.test.tsx`, `Library.test.tsx`, `ProjectIndex.test.tsx`, `TopBar.test.tsx`, `openLargeProject.test.tsx` |
| KEY-14 | Provide the information needed for a decision beyond the picture, including status, units and an equivalent way to inspect data | [Meaning beyond the picture](inclusion.md#meaning-beyond-the-picture) | Eye |

## Wording

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| WORD-1 | Texts are short, friendly and without jargon: "Could not save the photo.", not "Asset persistence failed" | [Wording](patterns.md#wording) | Eye |
| WORD-2 | Every text of the interface is written in English and has a translation. The specification `interface-language` demands this | [Wording](patterns.md#wording) | `texts.test.ts` |
| WORD-3 | Capitals only at the beginning: "Move to trash" | [Wording](patterns.md#wording) | Eye |
| WORD-4 | Buttons are verbs. Titles are nouns, or the same words as the button that opened them | [Wording](patterns.md#wording) | Eye |
| WORD-5 | "…" at the end means: something is still asked, or it is still working | [Wording](patterns.md#wording) | Eye |
| WORD-6 | Numbers have the right form: "1 photo", "2 photos". `count` chooses it, never a comparison with 1 | [Wording](patterns.md#wording) | Eye |
| WORD-7 | One word for one thing, as the list of words says: photo, project, library, edit, info, pick | [Wording](patterns.md#wording) | `words.test.ts`, `rules.test.ts` |
| WORD-8 | If a name must be shortened, keep it distinguishable and make the full name available by touch and keyboard. Never cut messages or buttons | [Text](foundations.md#text) | Eye |
| WORD-9 | Dates and numbers are in the language of the interface, not of the browser: decimal comma, sign for thousands and the space before "%" as that language writes them | [Dates and numbers](patterns.md#dates-and-numbers) | `rules.test.ts`, `format.test.ts` |
| WORD-10 | The label of a switch names what is on, not the state: "Reachable in this network" | [Checkbox and switch](components.md#checkbox-and-switch) | Eye |
| WORD-11 | A date, a number, a size, a share and a duration have one form each, and only `shared/format.ts` writes them: "26 Dec 2026", "1,234", "5.25 MB", "42%", "about 5 minutes left", "6000 × 4000" | [Dates and numbers](patterns.md#dates-and-numbers) | `formats.test.ts`, `format.test.ts` |
| WORD-12 | Isolate names with mixed writing directions from neighbouring counts, punctuation and actions. Preserve the original value | [Language and direction](inclusion.md#language-and-direction) | Eye |

## Fields and choices

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| FORM-1 | Give every field a visible label above it. A search can use an accessible name alone. A placeholder never supplies the name | [Fields](components.md#fields) | Eye |
| FORM-2 | An error is below its field and says what to do. After submitting, the field gets the focus. An error of the whole form is a `.message--danger` above the buttons | [Fields](components.md#fields) | `fieldBlocks.test.tsx`, `structure.test.ts` |
| FORM-3 | A field sets `type`, `autocomplete` and `enterkeyhint`, so that a phone shows the right keyboard | [Fields](components.md#fields) | Eye |
| FORM-4 | Choose one of five or more short values with the browser’s `select`, except for the five photo ratios in FORM-5. The control has `.field`, in a bar or a panel for the mouse with `.field--compact` | [Fields](components.md#fields) | `choices.test.ts` |
| FORM-5 | Use `SegmentedChoice.tsx` for 2 to 4 short choices and the five aspect ratios of a social media image on a phone. One is always chosen. The same choice has the same names in the same order everywhere, and the mark of the chosen segment is the same in forms and bars | [Segments](components.md#segments) | `choices.test.ts`, `SegmentedChoice.test.tsx`, `SocialMediaExportModal.test.tsx`, Audit |
| FORM-6 | Tabs change what a panel shows, segments change how it is shown: `ViewSegments.tsx`. Tabs stay in place when another one is chosen. Reveal it within its strip without scrolling the page | [Tabs](components.md#tabs) | `together.test.tsx`, `Tabs.test.tsx`, Eye |
| FORM-7 | A chip turns a tag or a filter on and off, and has `aria-pressed`. It never starts an action | [Chip](components.md#chip) | `choices.test.ts` |
| FORM-8 | A checkbox counts when its form is sent. A switch works at once and is `SwitchRow.tsx`: the label on the left, the switch at the right end of the section, what it means as a second line of the same label | [Checkbox and switch](components.md#checkbox-and-switch) | `settingsForms.test.ts`, `formBlocks.test.tsx`, `choices.test.ts` |
| FORM-9 | A choice that needs a second line, or names too long for segments, is `OptionCards.tsx`, a group of option cards around radio buttons. Radio buttons with a second line never stand without a card | [Option cards](components.md#option-cards) | `formBlocks.test.tsx`, `choices.test.ts` |
| FORM-10 | Above every list that is filtered stands how many entries are left, each filter to remove, and "Clear all" | [Active filters](components.md#active-filters) | Eye |
| FORM-11 | What the browser draws has its look in `components.css`, without a class | [What browsers draw](foundations.md#what-browsers-draw) | `rules.test.ts` |
| FORM-12 | What takes steps to turn on, such as a password or a sign-in, is a button with verb and object, not a switch. `StateSign.tsx` beside it says "On" or "Off" | [Checkbox and switch](components.md#checkbox-and-switch) | `accounts.test.tsx`, `ai.test.tsx` |
| FORM-13 | What only counts when a dialog is sent is a checkbox, also if a preview already follows it. It is never a switch | [Checkbox and switch](components.md#checkbox-and-switch) | `choices.test.ts` |
| FORM-14 | Every value on a scale is `SliderControl`, in a dialog as well as in the panel for edits, with its unit at the value | [Slider](components.md#slider) | `choices.test.ts` |
| FORM-15 | A field is `Field.tsx`: the label above, then the control, a hint, and an error, connected for screen readers. Only a search field, `.field--search`, may do without the label | [Fields](components.md#fields) | `fieldBlocks.test.tsx`, `structure.test.ts` |
| FORM-16 | A link to the guide is `HelpLink.tsx`, and its address is in `shared/help.ts`. What somebody needs to go on is not behind a link | [Link to the guide](components.md#link-to-the-guide) | `fieldBlocks.test.tsx`, `structure.test.ts` |
| FORM-17 | A value is set in one place, under one name. Two controls that seem to do the same are one, or their names and a sentence say how they differ | [One place for one thing](patterns.md#one-place-for-one-thing) | Eye |
| FORM-18 | The choice that decides what follows comes first, and among choices the most frequent one. What cannot work after it is not shown, and its values are kept | [One place for one thing](patterns.md#one-place-for-one-thing) | Eye |
| FORM-19 | An input that nobody sees, because its label shows the state, is the first thing in an element with `relative`. Otherwise the browser scrolls to a wrong place when it gets the focus, and a click moves the whole page | [Segments](components.md#segments) | `choices.test.ts` |
| FORM-20 | Use a menu for commands, a labelled choice for a value and a disclosure for optional details. A native select keeps the selected value visible, including when the set of options grows | [A value or details](controls.md#a-value-or-details) | `controlExample.test.tsx`, `photoFinder.test.tsx`, Eye |

## Lists, cards and tiles

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| LIST-1 | A row is at least 44 px high, and the whole row can be tapped | [Lists and data](components.md#lists-and-data) | Audit |
| LIST-2 | A tap anywhere on a tile opens it. Its menu is a button of its own | [Cards and tiles](components.md#cards-and-tiles) | Eye |
| LIST-3 | One group has one frame and no shadow. Inside it, use dividers and `bare` lists and disclosures. Preserve field boundaries, selection and focus | [One frame per group](controls.md#one-frame-per-group) | `formBlocks.test.tsx`, `structure.test.ts`, Eye |
| LIST-4 | A table is only for wide screens. On a phone its rows become a list | [Lists and data](components.md#lists-and-data) | Eye |
| LIST-5 | How a list is sorted is visible beside it, not hidden in the filters | [Lists and data](components.md#lists-and-data) | `photoFinder.test.tsx` |
| LIST-6 | A list of things is `List.tsx`: one box with a line between the rows, the title of a row bold and its second line muted. One action of a row is a quiet button at its right end; more than one are a menu ⋮ there. A row that leads on is tapped as a whole and has an arrow. An empty list is a sentence in the same box | [Lists and data](components.md#lists-and-data) | `formBlocks.test.tsx`, `accounts.test.tsx`, `structure.test.ts` |

## Colours

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| COL-1 | Colours are tokens, chosen by meaning and never by look. Every element works in the light and the dark theme | [Colours](foundations.md#colours) | Eye |
| COL-2 | A token is written without a value behind the comma: `bg-surface` | [Foundations](foundations.md) | `rules.test.ts` |
| COL-3 | Tokens named after a colour, and `--focus-ring`, are not used in new code | [Colours](foundations.md#colours) | Eye |
| COL-4 | Add each new pair of text or shape and its actual background to `colors.ts` before using it | [Colours](foundations.md#colours) | `designSystem.test.ts` |
| COL-5 | The colour labels of photos are data of the user. The interface does not use them | [Colours](foundations.md#colours) | Eye |

## Text

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| TEXT-1 | Text has one of the eight styles. Nothing is smaller than 11 px | [Text](foundations.md#text) | `rules.test.ts` |
| TEXT-2 | Two weights: 400 for reading, 600 for titles and actions. 500 is for labels of fields and chips | [Text](foundations.md#text) | Eye |
| TEXT-3 | No capitals for emphasis, no italics, no other fonts | [Text](foundations.md#text) | Eye |
| TEXT-4 | Numbers that change use `tabular-nums`, so that nothing jumps | [Text](foundations.md#text) | Eye |

## Distances and sizes

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| SPACE-1 | Distances are multiples of 4 px. 2 and 6 px are only used inside a control | [Distances](foundations.md#distances) | Eye |
| SPACE-2 | Everything for a finger is at least 44 px high and wide. A control may look smaller if its touch area is large enough | [Distances](foundations.md#distances) | Audit |
| SPACE-3 | On touch screens the text in fields is 16 px | [Text](foundations.md#text) | Eye |

## Shapes and levels

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| SHAPE-1 | A radius is one of the tokens: pill, dialog, card, item, tile. What is inside has a smaller one than what is around it | [Shapes](foundations.md#shapes) | `structure.test.ts` |
| SHAPE-2 | A line separates what lies on the page. Only what floats above it has a shadow, one of three | [Levels](foundations.md#levels) | Eye |
| SHAPE-3 | What lies above what is said with a token, never with a number | [Levels](foundations.md#levels) | `rules.test.ts` |

## Motion

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| MOTION-1 | Motion shows where something comes from or that something works. It is never decoration | [Motion](foundations.md#motion) | Eye |
| MOTION-2 | Times come from the tokens, which are 0 with reduced motion. An animation with another time has its own rule for reduced motion | [Motion](foundations.md#motion) | Eye |
| MOTION-3 | While a finger drags, the element follows it without delay | [Motion](foundations.md#motion) | Eye |

## Icons

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| ICON-1 | Icons are drawn in the code as lines in the colour of the text: 24×24, line 1.6, round ends. Filled icons are only for a state | [Icons](foundations.md#icons) | `gridSelection.test.tsx`, `Similar.test.tsx`, Eye |
| ICON-2 | One icon has one meaning everywhere. The focus frame only marks the AI | [Icons](foundations.md#icons) | Eye |
| ICON-3 | An icon is 20 px in round buttons and navigation, 16 px beside text | [Icons](foundations.md#icons) | Eye |
| ICON-4 | Beside a text, an icon is hidden from screen readers | [Icons](foundations.md#icons) | `gridSelection.test.tsx`, `Similar.test.tsx`, Eye |

## UX and UI reviews

These rules cover the review itself. Use the interface rule or principle that describes each problem in the [findings](findings.md).

| No. | Rule | More | Check |
| --- | --- | --- | --- |
| REVIEW-1 | Before testing, name the scope and revision and map every entry point, role, view and conditional control in scope to a case | [Plan the review](reviewing.md#plan-the-review) | Eye |
| REVIEW-2 | Follow each task from entry to the actual result and back, including choices that affect one another | [Plan the cases](reviewing.md#plan-the-cases) | Eye |
| REVIEW-3 | Run the planned cases in the application and record evidence for each required device, size, language, theme and input method | [Where to look](reviewing.md#where-to-look) | Eye |
| REVIEW-4 | Exercise every dynamic control in both directions and compare position, focus and state during the change, after it and after late responses | [Measure changes](reviewing.md#measure-changes) | Eye |
| REVIEW-5 | Check visual hierarchy and clarity separately in the default, common and fullest valid states | [Check visual order](reviewing.md#check-visual-order) | Eye |
| REVIEW-6 | Compare what the interface promises with what it sends, saves and lets each affected person do | [Verify the effect](reviewing.md#verify-the-effect) | Eye |
| REVIEW-7 | Interrupt each task and check failure, retry, cancellation and recovery with the original inputs and target | [Try recovery](reviewing.md#try-recovery) | Eye |
| REVIEW-8 | Account for every planned case and profile, preserve gaps and give every confirmed finding a permanent number | [Report coverage](reviewing.md#report-coverage) | Eye |
| REVIEW-9 | Assign, fix and guard every confirmed finding at every affected use, whatever its weight | [After the review](reviewing.md#after-the-review) | Eye |
| REVIEW-10 | Decide report completeness and acceptance of the fixes separately, with independent verification on the integrated revision | [Two decisions](reviewing.md#two-decisions) | Eye |

## Given up

Rules that do not count any more. Their numbers stay taken.

None so far. A row here has the number, what the rule said, and why it does not count any more.
