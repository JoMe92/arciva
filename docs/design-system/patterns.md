# Patterns

How elements work together. [Screens](screens.md) says what is where, [Interactions](interactions.md) what a click, a tap and a key do, and every rule here has a number in [Rules](rules.md).

## Layout

`useCompactLayout` is the only decision: `compact` below 1024 px width or 500 px height, `short` below 500 px height. Do not invent other widths for it.

| | Phone (`compact`) | On its side (`short`) | Desktop |
| --- | --- | --- | --- |
| Navigation | Bottom | Left edge | Header |
| Dialogs | Sheet at the bottom | Sheet, up to 94 % high | Centre |
| Filters | Sheet | Sheet in two columns | Popover |
| Panels | One at a time | Beside the photo | Both sides, can be resized |
| Actions for chosen photos | Action bar | Left edge | Header or above the grid |
| Controls | 44 px | 44 px | 36 px in bars |

- A page is `.app-screen`: header, content that scrolls, navigation. Only the content scrolls.
- **Frame of a page:** content that scrolls lies in `.page`, which has the width and the edges, and begins with `PageTitle.tsx`. Never set a width, an edge or the size of a title yourself. `.page--reading` keeps texts and forms narrow. A page that fills the screen, such as the map, has its `h1` as `sr-only`.
- **Where am I:** every page belongs to a place of the navigation, which marks it. The pages of the library are in `libraryPages.ts`, and the title of a page is its name there, on a phone as well.
- **Way back:** the navigation stays on a desktop; a phone has the arrow back instead of the logo.
- **Empty or loading:** in the middle of the free room (`m-auto`), below the title.
- Fixed bars use `.safe-top`, `.safe-bottom` and `.safe-x`, so that nothing lies under the notch or the home indicator. Elsewhere, `var(--safe-top)`, `--safe-right`, `--safe-bottom` and `--safe-left` say how much room is needed, not `env(safe-area-inset-top)`: the app for Android sets them itself.
- Nothing scrolls sideways, except strips that are made for it.
- The most important action on a phone is in reach of the thumb, at the bottom.
- The same function has the same name, the same icon and the same place in its row, on every device and every page.

## Dialogs

A dialog interrupts. Ask first whether it is needed:

- To change one value: do it in place.
- To show what happened: a [notice](components.md#notice).
- To show an error: a [message](components.md#message) where it happened.
- For a task with several steps or much content: a page.
- For many settings: parts with a row that leads to them, `SectionNav.tsx`, and every part built from `Section.tsx`. As each setting saves itself, the footer has only "Done", as `.btn--secondary`. A button that is about one of them opens the dialog there. What is for the whole server is a part of its own, which only its owner sees.

There is only one dialog at a time. It does not open by itself, and never when the app starts. If closing would lose something that took effort, it is kept or the dialog asks.

## Choosing

- **Desktop:** a click chooses, Ctrl adds, Shift chooses a range, Ctrl + A all.
- **Right-click:** a photo outside of the selection is chosen first, one of the selection keeps it. In the library, where choosing is a mode, the menu is for the photo alone.
- **Phone:** "Select" or holding a photo starts, a tap chooses, "Done" ends. The photos stay where they are.
- Chosen photos have a border in `--primary` and a tick, not only a colour.
- The number is always visible and is read out (`aria-live="polite"`).
- Actions say what they work on: "Export 12 photos". Without a choice they are not there, or disabled.

## Deleting and undoing

| What happens | What the interface does |
| --- | --- |
| Can be undone (edit, rating, trash) | Does it at once and offers "Undo" |
| Cannot be undone (empty the trash) | Asks in a dialog that says what is lost, with `.btn--danger` |
| Cannot be undone and is large (project) | Also asks for the name |

"Cancel" always is the way out, and never the highlighted button.

## Feedback

- Every press is visible at once, below 100 ms.
- What takes longer than about a second shows progress; what takes longer than about ten can be cancelled or goes on in the background.
- News that somebody else has caused, such as the selection of a client, is announced where the user is: `.badge--news` with a number on the way there, on every page, until it was looked at.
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
- **Never fail silently**, and never only in the console. A failure is a `NoticeBar.tsx` with `failed`, or stands where it happened. It stays until it is closed.
- **Without a connection, fail at once.** No change waits for the connection by itself, because then nobody can say what became of it. `queryClient.ts` sees to that for every `useMutation`. If sending again could do something twice, the request gets an id from `newId.ts` that the server knows again.
- **Say it in words.** What did not work, why, and what helps: "Could not move the photos to the trash. No connection to Arciva." Requests go through `send` or `request` in `shared/api`, which have the words for a missing connection. Never codes alone, never the text of the browser, never blame.
- **Changes save themselves.** A "Save" button is only for forms that are sent as a whole. Where changes save themselves, the last button is "Done", and the state of saving is visible.
- **Wait for the server** only with what cannot be taken back, costs money or time, or goes to other people: deleting for good, exporting, creating a link. The button then says "Creating…".

## Photos

- Around a photo there is nothing bright or colourful, and nothing covers it without need.
- "Only the photo" (F) hides all controls. Arrow keys, or a swipe on a phone, go to the next one.
- While a sharper version loads, the small one stays visible. Nothing jumps: the room is reserved.
- Zoom follows the finger or the pointer.
- "Hold to show the original" compares with the photo before the edits.
- An open photo looks and works the same wherever it was opened from: in a project, in the library, in a shared gallery.
- In a strip of photos, the open one is in the middle, so that the next ones can be seen.

## Suggestions of the AI

- Everything from the AI has the colour `--ai`, the spark, and a **dashed** border. Everything from the user has solid shapes and `--primary`.
- A suggestion never looks like a rating of the user, and disappears once the user has decided.
- The AI changes nothing on its own. "Use" takes a suggestion over, and it can be undone.
- A suggestion says why. The reasons are closed at first and open with one press (`RatingReasons.tsx`).
- Before the AI works on photos, the interface says where they go, how long it takes and what it uses up.
- The assistant is in reach on every page. A view that fills the screen shows `<AgentButton onPhoto />` among its controls, tells what it shows with `useTellAgent(…, 'over')`, and has the class `beside-assistant`, which leaves room for the chat, so that the photo stays visible.
- Without AI, nothing of it is visible, and nothing is missing. If the program is installed on the server, the place of the assistant leads to the settings.

## Keyboard and screen readers

- Everything works with the keyboard, in the order in which it is seen.
- Escape closes the top level only. Arrow keys move in menus, tabs and grids. Enter confirms.
- The focus ring is `outline-2 outline-offset-2 outline-focus` with `focus-visible:`. Where there is no room it lies inside (`-outline-offset-2`). Never remove it without a replacement.
- Use the elements of HTML before `role`. A `div` with `onClick` is not a button.
- Shortcuts are one letter, do nothing while the user writes, are named in the `title` ("Export (E)"), and are in the [list for users](../user-guide/shortcuts.md) and in `shared/shortcuts.ts`, which `?` shows. Use `useShortcuts` for them.
- One letter means the same on every page: E exports, I is the info, R turns, A adds to a project. With Shift, P, L and A go to the pages. Browsers keep many keys with Ctrl and Alt for themselves.
- Every page has one `h1`. Pictures have an `alt`, which is empty if the name is beside them.

## Wording

- The interface is in English: short, friendly, no jargon. "Could not save the photo.", not "Asset persistence failed".
- Capitals only at the beginning: "Move to trash".
- Buttons are verbs, titles are nouns or the same words as the button that opened them.
- "…" at the end means: something is still asked, or it is still working.
- Numbers with the right form: "1 photo", "2 photos".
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
| Keep (in a question before deleting) | Keep it, No |
