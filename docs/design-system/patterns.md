# Patterns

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
- Fixed bars use `.safe-top`, `.safe-bottom` and `.safe-x`, so that nothing lies under the notch or the home indicator. Elsewhere, `var(--safe-top)`, `--safe-right`, `--safe-bottom` and `--safe-left` say how much room is needed, not `env(safe-area-inset-top)`: the app for Android sets them itself.
- Nothing scrolls sideways, except strips that are made for it.
- The most important action on a phone is in reach of the thumb, at the bottom.
- The same function has the same name and icon on every device.

## Dialogs

A dialog interrupts. Ask first whether it is needed:

- To change one value: do it in place.
- To show what happened: a [notice](components.md#notice).
- To show an error: a [message](components.md#message) where it happened.
- For a task with several steps or much content: a page.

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
- Show the result at once and correct it if the server refuses. The user then learns why.
- An error says what did not work, why if it is known, and what helps: "Could not load the photos. The server does not answer." with "Try again". Never codes alone, never blame.
- What the user has entered stays after an error.
- `window.alert` and `window.confirm` are not used.

## Photos

- Around a photo there is nothing bright or colourful, and nothing covers it without need.
- "Only the photo" (F) hides all controls. Arrow keys, or a swipe on a phone, go to the next one.
- While a sharper version loads, the small one stays visible. Nothing jumps: the room is reserved.
- Zoom follows the finger or the pointer.
- "Hold to show the original" compares with the photo before the edits.

## Suggestions of the AI

- Everything from the AI has the colour `--ai`, the spark, and a **dashed** border. Everything from the user has solid shapes and `--primary`.
- A suggestion never looks like a rating of the user, and disappears once the user has decided.
- The AI changes nothing on its own. "Use" takes a suggestion over, and it can be undone.
- A suggestion says why. The reasons are closed at first and open with one press (`RatingReasons.tsx`).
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
| Photo | Image, asset, picture |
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
