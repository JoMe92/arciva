# Patterns

How elements work together. [Screens](screens.md) says what is where, [Interactions](interactions.md) what a click, a tap and a key do, and every rule here has a number in [Rules](rules.md).

## Layout

`useCompactLayout` chooses the layout for every page (LAY-1). It sets `compact` below 64rem wide (1024 px at the usual text size) or 500 px high, and `short` below 500 px high. The width follows the browser font size even while the page is open. At 200 % a 1440 px window therefore uses the phone layout (LAY-14).

For the names in a header, `usePageFrom` and `useNarrowPage` measure the room left after the chat takes its share. Their widths are given at the usual text size and grow with it. At 1024 px with the usual text size, `AppHeader` keeps the logo without its wordmark and reduces the gaps so the actions and menu fit in one row. A wide, short screen still gets the compact controls. In the shared gallery the visitor's controls stay below the photo. In a project the header already gives the position of the photo, so the rating bar leaves it out.

**Room inside a page.** A row can wrap, a grid can change its columns and a header can drop words while the layout stays the same. Measure the space that part has, including when a panel or the chat is open. Use `@container` for the photos and feedback in a gallery and the suggestion in the rating bar. In a [header](components.md#header), use the width left for the page. A narrow row on a desktop keeps desktop navigation and actions.

| | Phone (`compact`) | On its side (`short`) | Desktop |
| --- | --- | --- | --- |
| Navigation | Bottom | Left edge | Header |
| Dialogs | Sheet at the bottom | Sheet, up to 94 % high | Centre |
| Filters | Sheet | Sheet in two columns | Popover |
| Panels | One at a time | Beside the photo | Both sides, can be resized |
| Actions for chosen photos | Action bar | Left edge | Header or above the grid |
| Controls | 44 px | 44 px | 36 px in bars |

- A page is `.app-screen`: header, content that scrolls, navigation. Only the content scrolls.
- **Frame of a page (LAY-2):** `.app-screen` holds the header, a scrolling `main` and the navigation. Put `.safe-x` on `main` and `.page` inside it. The page supplies the width and edges. Add `.page--reading` for texts and forms, including the destination for photos shared from another app. Search and filters scroll with the projects.
- **One title (LAY-3):** pass the same name to `AppHeader` and to `PageTitle.tsx` at the start of the content, even while loading or when empty. On a desktop, `PageTitle` shows the `h1`. On a phone, `AppHeader` shows it and only the hint, such as the number of photos, stays in the content. “Where else?” keeps the photo beside its name in the selection bar. A page that fills the screen, such as the map, has its desktop `h1` as `sr-only`.
- **Large letters:** `large-letters:` stands for a phone whose user has set letters so large that two things do not fit beside each other. They then stand below each other: search and filters in two rows, projects in one column. Sizes of text are in `rem`; where a word has to fit, as below an icon in the bar at the bottom (`.bar-word`), it grows as far as there is room. Words on a button take a second line.
- **Where am I:** every page belongs to a place of the navigation, which marks it. The pages below a place are in `navPages.ts`, and the title of a page is its name there, on a phone as well. The devices and "Switch to Arciva" are opened from the settings and mark their button in the header; on a phone, the settings are in the menu, and only the title says where one is. A page stands where its things come from: what is made of the photos of a project is found in the project, and what belongs to the equipment is not a page of the library.
- **Way back:** the navigation stays on a desktop; a phone has the arrow back instead of the logo.
- **Empty or loading:** in the middle of the free room (`m-auto`), below the title: `EmptyState.tsx` and `Loading.tsx`. The page needs `min-h-full` for it. Never center it with `justify-center` alone: with large letters or little room, the top would be cut where nobody can scroll to. With `m-auto`, it begins at the top then.
- Fixed bars use `.safe-top`, `.safe-bottom` and `.safe-x`, so that nothing lies under the notch or the home indicator. Elsewhere, `var(--safe-top)`, `--safe-right`, `--safe-bottom` and `--safe-left` say how much room is needed, not `env(safe-area-inset-top)`: the app for Android sets them itself.
- Nothing scrolls sideways, except strips that are made for it.
- **Beside the [assistant](components.md#assistant) (LAY-13)** measure the project after subtracting the chat and both resize handles. Leave the grid or open photo at least half of this width and at least 360 px. Collapse the project panel first, then narrow or collapse the photo panel. A panel the user explicitly opens takes priority. Restore the chosen widths when space returns (SCREEN-9). With the default thumbnail size and the chat at its usual width or at half the screen, check for at least three photos per row at 1440 px and two at 1024 px.
- **What is compared stands in sight together**, on every size (LAY-20), for example the four wheels of the colour grading. With too little room, it gets smaller or shows less, and a large view of one has the rest. Measure the area in which it scrolls, not the screen, as `useWheelLayout` in `wheelLayout.ts` does it.
- The most important action on a phone is in reach of the thumb, at the bottom.
- The same function has the same name, the same icon and the same place in its row, on every device and every page. Keep the relative order when a panel folds into a rail or actions move into a menu (LAY-9). In the library, "Share gallery" follows "Export" and comes before the turns wherever these actions appear together.

### What stays in place

Whoever presses a button looks at that spot, and often presses again there. So nothing moves away under the pointer, and what somebody has just read stays where it was:

- **An area with changing content** (the controls of the chosen tool, the steps of a dialog, the result of a search) has the height of its largest usual content. What does not fit scrolls inside, or is under "More".
- **What comes and goes** has its room all the time (a value that is only there after a change, a hint, the number of selected photos), floats above the page, or stands at the end of what it belongs to. Use `invisible`, not leaving it out.
- **The assistant in a header** has room for its icon and, where shown, its translated name from the first paint. Until the current account has an action there, keep the space with a hidden span that takes no clicks or focus. Progress goes between the title and the actions, so the plus on Projects and the filters in a project stay put (LAY-17, SCREEN-1).
- **A button that changes its word**, such as "Export" and "Exporting…", keeps its width, or stands where nothing comes after it.
- What somebody opens may push what is below it, because that is what they asked for. What is above it stays.
- **News above the page** takes its height from the page (FB-9), so it would move everything. What can wait, such as a question or a new version, therefore comes with the next page. Only what changes what the user may do now, such as a lost connection, or is about the safety of the account, such as a new device, comes at once.

### Levels of a view

At most three levels lie between a page and a control: a **part** (a tab, a jump mark), a **section** in it, and **"More"** for what is rare. Titles, boxes and choices that only lead to the next one count as levels as well. The tab "Edit" of the inspector does not count, as it is the place where the tools stand: a level is what somebody opens inside it, such as "Light", then "Curve", then "More". If a fourth seems necessary, one of the others only repeats something, or the task needs a view or a dialog of its own.

### One place for one thing

- **One button for a function.** Two buttons for the same thing in one view make people look for the difference. Keep the one that stands where the thing is, for example deleting in the menu ⋮ of the row. A key and a right-click may lead there as well (MENU-7). Three pairs are meant, because the second one stands where the eye is at that moment: "Clear filters" in an empty result (FB-12) and "Clear all" above the list (FORM-10), "Undo" in the notice (UNDO-1) and the button for undo, and "×" and "Cancel" in a dialog (DLG-6).
- **One control for a value, with one name.** Two sliders for nearly the same, such as "Brightness" and "Exposure", need names that say the difference, and a sentence. Otherwise one of them goes.
- **What decides comes first.** Color or black and white, a file or a page, a person or everybody: this choice stands above what depends on it, and the most frequent answer stands first or is chosen already. What makes no sense after it is not there, and comes back with its values when the choice is taken back.
- **Keep an existing password by default** (FORM-17, FORM-18). Under "Password for visitors", offer "Keep", "Replace" and "Remove". Only "Replace" shows the required field. A blank field never removes protection. For "Remove", say who will gain access and name the removal on the save button (BTN-4, P4).
- **When the connection changes**, say what the main action will do now (FORM-18, KEY-12, P5). Show and check only the settings that can take effect. Offer a preset only if every part of it works. For example, when the [phone exports JPEGs](../../openspec/specs/photo-export/spec.md#requirement-export-on-the-phone), even a JPEG preset with a watermark waits for the server. Bring back the server choices with their values when the server can take over again.

## Dialogs

A dialog interrupts. Ask first whether it is needed:

- To change one value: do it in place.
- To show what happened: a [notice](components.md#notice).
- To show an error: a [message](components.md#message) where it happened.
- For a task with several steps or much content: a page.
- For many settings: parts with a row that leads to them, `SectionNav.tsx`, and every part built from `Section.tsx`. As each setting saves itself, the footer has only "Done", as `.btn--secondary`. A button that is about one of them opens the dialog there. What is for the whole server is a part of its own, which only its owner sees.

Use one dialog at a time. Avoid unsolicited prompts at startup. The [phone analysis question](../../openspec/changes/phone-photos/specs/ai-photos/spec.md#requirement-consent-for-phone-photos) is tied to an eligible backup rule with AI enabled. Ask once, including after an update when consent is unanswered. Closing means no. Keep the question until the decision is saved. If closing would lose something that took effort, it is kept or the dialog asks. The [assistant](agents.md#context-and-guidance) may open Settings above a dialog while keeping the work underneath. If Settings is already open, go to the requested part in that dialog (DLG-2).

Keep a draft with the item it belongs to (DLG-4, SAVE-3). In a [shared gallery](../../openspec/specs/shared-galleries/spec.md#requirement-drafts-in-the-open-gallery), visitors can close the comments sheet or the photo and come back to the same text and mark. Keep the message with the selection separately. A late reply clears only the unchanged draft that was sent. Show a failure with that draft, even if another photo was open when the reply came.

**A result shown only once needs confirmation** (DLG-4, DLG-7, SAVE-3). When turning on a [second factor](../../openspec/specs/accounts/spec.md#requirement-second-factor), keep the form and its dialog open while the server answers. If it refuses the code, keep the entry and allow another attempt or Cancel. When the recovery codes arrive, focus the instructions. Keep the dialog open and disable links that leave Settings until the user chooses **I have kept them**. On the required setup page, the same protection applies to **Log out**. Never save the codes on the device.

**Closing the application window (DLG-4).** The browser and the desktop window ask in the same situations, including a paused upload. The desktop uses a question of the system, with the safe choice selected. Escape, closing the question or cancelling keeps the page and its work in place. Opening the question must never stop an upload. Once all photos have arrived, preparing previews alone needs no question.

## Choosing

- **On a desktop**, a click chooses in a project. In the library and trash it opens the photo until choosing begins. There, use "Select", the circle on the tile, Ctrl or Shift to start. [Grid interactions](interactions.md#a-photo-in-a-grid)
- **Escape** in the project grid returns to a single selected photo. Its mark, focus and position replace the count of selected photos. In the library and trash, Escape clears the marks and **Select** replaces **Done**.
- **Right-clicking outside the selection** replaces it in a project. In the library the menu is for that photo alone and the selection stays. In both, a right-click inside a selection keeps it and acts on it.
- **Phone:** "Select" or holding a photo starts, a tap chooses, "Done" ends. The photos stay where they are.
- Selected photos have a border in `--primary` and the tick of `SelectMark.tsx`, not only a colour.
- The word is "selected", and the number is "12 selected". It is always visible and is read out (`aria-live="polite"`).
- **Similar photos** has the same mark. That it means the trash there, the bar with "Move to trash" says. Its button "Mark the others" keeps the name that the [specification](../../openspec/specs/photo-library/spec.md) gives it.
- Actions say what they work on, for example "Export 12 photos". Without a choice, actions that need one are absent or disabled. [Check the target](agents.md#check-the-target) when a command can also take all shown photos.
- Keep the chosen destination through a refresh (SEL-9, KEY-12). If the list fails, offer **Try again** in place (FB-16). If the destination disappears, keep its name, explain the loss and disable the action until the user chooses again. **Add to the gallery** must never turn into **Create link** on its own.

## Deleting and undoing

For direct actions use the table below. A request to the assistant follows [AI-12](agents.md#decisions), even when the result can be undone.

| What happens | What the interface does |
| --- | --- |
| Can be undone (edit, rating, trash) | Does it at once and offers "Undo" |
| Cannot be undone (empty the trash) | Asks in a dialog that says what is lost, with `.btn--danger` |
| Delete one item for good in a panel or inside a dialog | [Ask in place](components.md#popover) on that item with `DeleteQuestion.tsx` (BTN-13). This includes taking back a gallery comment. Mention its mark if it has one. |
| Cannot be undone and is large (project) | Also asks for the name |

Until confirmation, "Cancel" is the way out and is never highlighted. Once deletion starts, the [dialog](components.md#dialog) stays open until the result arrives. If deletion fails, show the error (SAVE-4). An inline question puts the focus on "Keep".

## Feedback

- Every press is visible at once, below 100 ms.
- What takes longer than about a second shows progress; what takes longer than about ten can be cancelled or goes on in the background.
- News that somebody else has caused, such as the selection of a client, is announced where the user is: `.badge--news` with a number on the way there, on every page, until it was looked at.
- A new login is [news above the page](components.md#news-above-the-page) (FB-9, FB-10). Keep the message until every new device in the current list has come into view or the user chooses **That was me**. Opening Settings, loading an old list or choosing **Ask me later** confirms nothing. Changes to the login that the list cannot show still need an answer.
- `window.alert` and `window.confirm` are not used.
- An address that does not exist says so, and offers a way on.

## Sending and saving

Who sends a message trusts that it arrives, and goes on. Arciva works the same way:

| Step | What the user sees |
| --- | --- |
| Pressed | The result, at once: the star is set, the message is in the chat, the field is empty |
| On its way | Nothing, or a quiet word: "Saving…", "Sending…". Nobody has to wait for it |
| Arrived | The quiet word goes, or says "Saved" |
| Not arrived | It stays where it was put, says "Not sent." or "Could not …", and has "Try again" |

- **Never lose anything.** What was written, chosen or selected is still there after an error. If something had disappeared already, it comes back, and so does the selection.
- **Keep the submitted values together** (SAVE-10). For a single decision such as download permission, make all fields that affect it read-only or disabled until it finishes. Restore them with their values on failure. Only offer Cancel during a request when it can prevent the effect. For repeated work such as naming versions, allow a second draft. On success clear only the submitted draft if it is still current. Never move focus from the next task.
- **Check the reply before offering Undo** (SEL-9, UNDO-1). A count alone cannot identify a subset. When fewer files changed than requested, refresh the list, explain the difference and withhold the inverse for the whole selection. A shortcut or a queued Undo has the same scope as the button.
- **Never fail silently**, and never only in the console. A failure is a `NoticeBar.tsx` with `failed`, or stands where it happened. It stays until it is closed.
- **Name what was checked (P7, FB-8, SAVE-4).** In the phone backup, show failed files and files over the size limit separately from those still waiting. Explain missing access or missing counts in Settings and keep **This phone** in reach for details. Once the counts agree, “No uploads pending” applies only to the selected files. A file deleted in Arciva can also leave the queue.
- **Downloads on a phone** (FB-7, FB-11, SAVE-4). Announce a saved file only after the device confirms it. For a server file, say that the download has started only after permission and the request to the device. Cancelling the mobile data question needs no message. Keep the error and **Try again** in reach of the keyboard inside an open dialog. Retry the same file and check permission again for mobile data.
- **Without a connection, show what is waiting.** A normal `useMutation` reports failure at once through `queryClient.ts` (SAVE-5). For example, a failed move to the trash restores the selection and offers "Try again". If sending again could do something twice, the request gets an id from `newId.ts` that the server knows again.
- **Edits and ratings are kept on this device.** For these, colour labels and picks, use the [outbox and saving state](components.md#state-of-saving) (SAVE-9). Keep the change visible through a reload, show how many photos are waiting and retry automatically. Only say "Saved" after confirmation. The [photo-adjustments specification](../../openspec/specs/photo-adjustments/spec.md#requirement-changes-arrive) also covers a refusal and a newer edit on another device.
- **Say it in words.** What did not work, why, and what helps: "Could not move the photos to the trash. No connection to Arciva." Requests go through `send` or `request` in `shared/api`, which have the words for a missing connection. Never codes alone, never the text of the browser, never blame.
- **Sharing with another app.** Closing the share sheet (`AbortError`) needs no message. If sharing fails, keep the link or the finished files and show a [message](components.md#message) beside the action. Offer “Try again” with the same content and a choice to copy the link or download the files. Neither happens automatically (FB-7, SAVE-4, SAVE-6).
- **Changes save themselves.** A "Save" button is only for forms that are sent as a whole. Where changes save themselves, the last button is "Done", and the state of saving is visible.
- **Drafts show “Not saved” from the first change.** Keep the status in sight on a phone, too. Only the request may wait for more edits. When leaving a [draft](../../openspec/specs/drafts/spec.md), including with the browser’s Back button, keep the editor open until the latest change arrives. If saving fails, show the reason and offer “Try again”, “Cancel” to keep editing and an explicit “Discard changes”. Escape keeps the work (SAVE-3, SAVE-4, SAVE-7, DLG-4).
- **Wait for the server** only with what cannot be taken back, costs money or time, or goes to other people: deleting for good, exporting, creating a link. The button then says "Creating…".
- **Sending a visitor’s selection locks it** (SEL-9, SAVE-8). Show taps and stars at once. Keep **Send selection** disabled until the server has confirmed every change, including changes to several photos. A late reply must leave newer choices intact. Show a failure and its retry in the open photo, or in the grid when the photo closes (SAVE-4, FB-7, FB-8). [Selection by visitors](../../openspec/specs/shared-galleries/spec.md#requirement-selection-by-visitors)

## Photos

- Around a photo there is nothing bright or colourful, and nothing covers it without need.
- "Only the photo" (F) hides the bars and tools. Keep the button to show them again in the same corner. Arrow keys, or a swipe on a phone, go to the next one. If its preview is still missing, show the waiting message clear of that button and keep the button available (PHOTO-2, INPUT-5).
- While a sharper version loads, the small one stays visible. Nothing jumps: the room is reserved.
- A photo that stands there without its edits says so after 1 s, at its lower edge (`EditsComing.tsx`).
- In a grid, the best placeholder is the one nobody sees: load ahead where the user is heading, always the nearest photo next, and nothing that has left the grid. [What a tile shows until then](components.md#progress)
- Zoom follows the finger or the pointer.
- At 100 %, one pixel of the photo is exactly one pixel of the screen (PHOTO-11), also on a screen with 1.5 or 2 pixels per point. A photo that is a pixel too wide, or starts between two pixels, is drawn anew by the browser and loses its finest detail, grain first. `photoPixels.ts` puts size and place on whole pixels.
- "Hold to show the original" compares with the photo before the edits.
- The same version of a photo looks and works the same wherever it is opened (PHOTO-9). A project shows its own edits. The library shows the original without project edits, even when filtered to one project. An imported export already includes the changes made before import.
- If the photo belongs to a project, say which version is on view beside the controls. Name every project and mark the ones with known edits. Keep the project name and “Edited” separate when read aloud (KEY-12). Open the same shot in the chosen project, even when several have edits. Never pick one by order or date. Hide the explanation with the controls in "Only the photo".
- Use the same [neutral ground](foundations.md#on-photos) for working in a project, looking through the library and comparing photos, even in a dialog that fills the window. “Only the photo” and the slideshow use black.
- In a strip of photos, at least two are in sight on each side of the open one. The strip moves only as far as that needs.

## Suggestions of the AI

- A suggestion has the colour `--ai`, the focus frame of `AiMark.tsx`, and a **dashed** border. A user choice has solid shapes and `--primary`.
- A suggestion never looks like a rating of the user, and disappears once the user has decided.
- Applying a suggestion takes a choice such as “Use” and can be undone. An explicit [request in chat](agents.md#the-assistant-in-arciva) has its own confirmation rules. When enabled, [analysis of eligible new imports](../../openspec/specs/ai-photos/spec.md#requirement-analyze-imported-photos) can add descriptions and turn photos the server left unchanged. Explain that continuing effect when enabling it. Check [permission and destination](trust.md#ai-and-data) separately for phone photos and for earlier imports.
- An X with a dashed border and the focus frame (`DiscardBadge` in `discard.tsx`) suggests to delete a photo. That of the user has neither. "Keep" ends it (`DiscardNote`).
- A suggestion says why. The reasons are closed at first and open with one press (`RatingReasons.tsx`).
- Before the AI works on photos, say where they go, how long it takes and what it uses up. For **Analyze … from before**, put the count on the button and a visible explanation just above it, linked by `aria-describedby`. Name the program and company for photos, explain that the analysis counts towards the plan and say what happens at the limit. If there is no reliable estimate for time or usage, say so.
- Keep the enabled assistant in reach during photo work. A view that fills the screen shows `<AgentButton onPhoto />` among its controls, tells what it shows with `useTellAgent(…, 'over')`, and has the class `beside-assistant`, which leaves room for the chat, so that the photo stays visible.
- Beside a dialog, the assistant is in reach as well, except for a question before something is lost. It never closes the dialog, because what was entered there would be lost.
- Keep ordinary photo tasks usable without AI. When the program is installed but switched off, the main assistant entry leads to setup. Omit setup over photos and dialogs. Hide actions that are unavailable.
- Settings of the AI first show what works already, and with what: each part has its state (`StateSign.tsx`), as in `SearchSettings.tsx`. What costs extra comes after that and says that it is optional, what it changes, who bills it, and what is sent. Steps that follow each other have a number, and something that does two jobs is named at each of them with that job.

## Keyboard and screen readers

Use the [names and states](agents.md#reading-the-screen) of controls to follow a whole task, including failures and recovery (KEY-12).

- Everything works with the keyboard, in the order in which it is seen.
- Check the page by navigating landmarks, then headings (KEY-7). Include splitters and panels in the work area. Give a group of level-three tools a level-two parent. A visually hidden title may label a work area when the layout already identifies it.
- Read the control aloud using only its visible label (KEY-10). Include that text in the accessible name, then add the context needed to distinguish duplicates. In **People**, several photos can show the same date. Name the date and the filename.
- Escape closes the top level only. Arrow keys move in menus, tabs and grids. Enter confirms.
- The focus ring is `outline-2 outline-offset-2 outline-focus` with `focus-visible:`. Where there is no room it lies inside (`-outline-offset-2`). Never remove it without a replacement.
- Use the elements of HTML before `role`. A `div` with `onClick` is not a button.
- Shortcuts are one letter, do nothing while the user writes, are named in the `title` ("Export (E)"), and are in the [list for users](../user-guide/shortcuts.md) and in `shared/shortcuts.ts`, which `?` shows. Use `useShortcuts` for them.
- Give each page and tool its own section in both lists (KEY-5). Name what needs the focus when the same key does different things. With a line end focused, Delete removes the line. On a mask handle the arrow keys move the handle. Only list an optional tool's key when the tool is available for this photo. In the archive, leave out N for a new project.
- One letter means the same on every page: E exports, I is the info, R turns, L adds to a project, A opens the assistant. With Shift, P, L and A go to the pages Projects, Library and Archive. Browsers keep many keys with Ctrl and Alt for themselves.
- Keep exactly one `h1` while a page loads, when it is empty and when something goes wrong (KEY-7). On compact screens `AppHeader` supplies it. On wide screens put `PageTitle.tsx` before the content that changes. For example, “Import” stays the page title and the `h2` shows “No shared photos” or the number left to import. The visible “2 photos” has the accessible name “Import 2 photos” (KEY-11).
- Every image has an `alt`. Leave it empty for decoration or if the same information is already available in context. A filename can identify a file without conveying the reason to choose it. See [meaning beyond the picture](inclusion.md#meaning-beyond-the-picture).
- If a button has an `aria-label`, it contains the words that are on the button, one after the other: "Auto exposure" for "Auto". Who controls the page by voice says what they see. This counts for the translation as well: "Auto: Belichtung", not "Belichtung automatisch".
- A heading is at most one level below the one before it. The name of a part that opens and closes is a heading with the button in it.

## Wording

- Write short, friendly English source messages such as “Could not save the photo.” Supply German through the same translation system, including accessible names and errors. Translate whole messages, preserve user text and check [language and direction](inclusion.md#language-and-direction).
- Capitals only at the beginning: "Move to trash".
- Buttons are verbs, titles are nouns or the same words as the button that opened them.
- "…" at the end means: something is still asked, or it is still working.
- Numbers with the right form: "1 photo", "2 photos". `count` chooses it, never a comparison with 1.
- Dates, numbers, sizes and durations have one form each, see [Dates and numbers](#dates-and-numbers).
- One word for one thing:

| Write | Not |
| --- | --- |
| Photo | Image, asset, picture (an image is only what is made of photos, for example for social media) |
| Project | Album, collection |
| Library | Hub, image hub |
| Edit, edits | Quick fix, adjustments |
| Info | Details, metadata |
| Pick, reject | Flag, favourite |
| Move to trash | Delete, if it can be undone |
| Delete for good | Delete permanently |
| Log in, Log out | Sign in, logout |
| Suggestion | Prediction, AI result |
| Auto | Auto enhance |
| Edit all (of the selected photos) | Batch |
| Selection (what a client has chosen) | Choices, feedback |
| Clear filters, and "Clear all" in the bar of the active filters | Reset filters |
| Previous photo, Next photo | Previous image |
| Change capture date | Change date |
| Archive, Unarchive | Move back to the projects |
| Keep (in a question before deleting) | Keep it, No |
| Selected, "12 selected" | Marked, chosen |
| Collage, photo book, film (drafts that the user arranges) | Creation, post; "collage" for one image that Arciva arranges by itself |
| Color profiles (calibrations, film profiles and lookup tables) | Presets, looks |

## Dates and numbers

Every kind of value has one form, and one function in `shared/format.ts` that writes it. Only this file calls `Intl` and `toLocale…`. A date or a number is never put together by hand, and never written with `toFixed` or `String`, also where it is small today. All of them are in the language of the interface, not of the browser.

| What | Function | English | German |
| --- | --- | --- | --- |
| Number | `formatNumber` | 1,234 | 1.234 |
| Number with its word | `count`, `countPhotos` | 1,234 photos | 1.234 Fotos |
| Count in a tree or on the map, where a whole number has no room | `formatCount` | 1.2k | 1,2k |
| Number with decimals | `formatDecimal(value, digits)` | 2.5 | 2,5 |
| Size of a file | `formatBytes` | 5.25 MB · 271 GB · 1.5 TB | 5,25 MB · 271 GB · 1,5 TB |
| Price of a provider | `formatDollars` | $1.50 | 1,50 $ |
| Date | `formatDate` | 26 Dec 2026 | 26. Dez. 2026 |
| Date with time | `formatDateTime` | 26 Dec 2026, 11:33 | 26. Dez. 2026, 11:33 |
| Time of today | `formatClock` | 11:33 | 11:33 |
| Day of the next weeks, in a sentence | `formatWeekday` | Saturday 26 December | Samstag, 26. Dezember |
| Month and year, as a heading | `formatMonthYear` | December 2026 | Dezember 2026 |
| Month below its year | `formatMonth` | December | Dezember |
| Share | `formatPercent` | 42% | 42 % |
| Time that is left | `timeLeft` | about 5 minutes left | noch etwa 5 Minuten |
| Length of a film or of music | `formatDuration` | 1:05 | 1:05 |
| Measures | `formatSize` | 6000 × 4000 | 6000 × 4000 |

- **Numbers** always have the sign for thousands. Only `formatCount` shortens, and only in trees and on the map.
- **Sizes** have up to three digits and go up to TB, so "used", "total" and "free" in one line look the same. 1 KB is 1024 B. What is not known is "—".
- **Dates** have the short month, so that day and month cannot be mixed up. The time follows only where it helps to tell two things apart: when a photo was taken, when a device was last seen.
- **Percent** is rounded down, so 100 % means that it is done. The sign and the space before it come from the language: pass the whole value into the text, `t('Uploading, {value}', { value: formatPercent(share) })`, and never write "%" into a text.
- Which photo of how many is open is a text, "4 of 23", see [Where things live](screens.md#where-things-live).
- A value that changes while somebody watches has `tabular-nums`.
