# Designing a task

Start with the change someone came for. For example, “I want to take two photos out of this project and keep them in my library.” That last part decides the action. **Remove from project** keeps the photos in the library. **Move to trash** takes them out of every project. A bin icon alone would leave the most important question open.

Before drawing a screen, walk the path in both directions. [Choose a surface](platforms.md#choose-a-surface) for the action, check [who can access the result](trust.md) and describe the [nonvisual path](inclusion.md#meaning-beyond-the-picture).

| Step | What someone needs to know | What the interface supplies |
| --- | --- | --- |
| Arrive | Where am I? | Current place, page or project name, way back |
| Find | Why am I seeing these photos? | Source, search, active filters, order and count |
| Choose | Which photos will change? | Marks on the photos, a count and actions for that selection |
| Act | What does this do? | A verb and its object, any consequence that is hard to reverse |
| Check | Did it work? | The changed content, progress while it runs, a clear result or a way to recover |
| Return | Can I continue where I was? | Focus back at the control, the last photo in sight, undo where possible |

## Choose a place

Put a control close to what it changes. Changing a rating belongs beside the photo. Finding all photos with that rating belongs above the list. Changing the language belongs in Settings.

| What the user needs | Where it goes | How to leave |
| --- | --- | --- |
| Return to a collection or move between collections | A page under Projects, Library, Archive or Color profiles. Keep the parent marked. Put account and device preferences in Settings | Main navigation or the parent link |
| Narrow or sort the collection | Controls above the results. Keep active filters visible when their editor closes | Remove one filter or clear all |
| Work on the selected photos | Commands by the count. In a project, **Actions** changes the photos and **Share** makes something from them | End the selection |
| Adjust something while looking at the result | A control in place or a panel beside the content. Use **Info** for facts and **Edit** for changes | Close the panel or change its tab |
| Inspect a library photo or compare photos | A viewer that fills the window. Keep the project workspace in its frame when switching from Grid to Detail | Back to the grid with the last photo in sight |
| Choose one of several commands | A menu at the trigger. Put less frequent actions in **More** | Choose, press Escape or tap outside |
| Supply information for one action | A dialog with a named action and Cancel. Settings that save themselves end with Done | Return focus to the opener |
| Follow work that continues elsewhere | Progress in the header, details on demand | Close the details while the job continues |

See [where things live](screens.md#where-things-live), [dialogs](patterns.md#dialogs) and [the controls to use](components.md#which-one). Keep the path to a control short (LAY-18). In Edit, for example, open a part, a tool and at most **More**.

**Returning to photos (NAV-8).** Keep the top photo in sight when the grid changes its columns. On leaving a viewer, reveal the last photo seen and leave the grid still if it already fits. On returning within five minutes, restore the library source, search, filters and place, or the place in the project. A project also remembers its last view and photo on the device. A direct link takes precedence. Forget these on logout. See [photo-grid](../../openspec/specs/photo-grid/spec.md).

## Guide the eye

In the library, the eye should go to the pictures first, then to the reason these pictures are here, then to the available actions. In a dialog, it should go to the decision and what it affects. Check the hierarchy by reading only the titles, counts and button labels.

| Layer | Visual treatment | Shared building blocks |
| --- | --- | --- |
| Place | Quiet Stone Trail background, a single title and a marked destination | `.app-screen`, `.page`, `PageTitle.tsx`, `AppNav.tsx` |
| Subject | Give the photos the largest uninterrupted area. Use a neutral grey around an edit, square corners on an open photo and a quiet placeholder while it loads | `--photo-ground`, `--photo-place`, [controls on photos](components.md#controls-on-photos) |
| Groups | Group by proximity first. Separate sections with space or a line. Use a single list for repeated rows and reserve shadows for things that float | `Section.tsx`, `List.tsx`, `--border`, [levels](foundations.md#levels) |
| Actions | At most one filled action for a page or dialog. Outline secondary actions, keep local actions quiet and separate removal at the end | `.btn--primary`, `.btn--secondary`, `.btn--plain`, `.btn--danger-plain` |
| Detail | Give the title more weight than the explanation. Keep changing numbers aligned and let messages wrap | [Text styles](foundations.md#text), `text-body`, `text-footnote`, `tabular-nums` |
| State | Show a tick for selection, a ring for focus and a dashed edge with the AI mark for a suggestion. They can coincide on the same photo | `SelectMark.tsx`, `--focus`, `AiMark.tsx`, [colours](foundations.md#colours) |

Use the [spacing scale](foundations.md#distances) to show relationships. For example, allow 8 px between an icon and its word, 16 px between form fields and 24 px between sections in a dialog. Keep the same grouping and meaning in both themes. Use [motion](foundations.md#motion) only to explain a change. The final state must make sense with motion off.

## Make room

Use `useCompactLayout` (LAY-1). At the usual text size the compact layout starts below 1024 px wide **or** below 500 px high. A short screen uses the side arrangement even if it is wide.

| Region | Desktop | Upright phone | Short screen |
| --- | --- | --- | --- |
| Main navigation | In the header | Bottom | Left edge |
| Selection actions in the library | Next to the count, overflow in More | Replace bottom navigation | Replace navigation on the left |
| Tools in a project | Beside the photo | Below the photo | Beside the photo |
| Assistant | Right of the page, up to half the width | Lower half | Beside the page |

Protect the subject, its name and the way back first. Move secondary commands into the existing menu as room runs out. Keep the same names when only icons fit in the header. Reserve room for changing counts and progress. Keep touch targets at least 44 px across, including in landscape. A mouse toolbar can use 36 px controls.

Measure the space left **inside** the page. A 1440 px window with half given to chat leaves 720 px for the page. Collapse panels as needed, keep the photo visible and restore the chosen panel widths when space returns. See [adaptive layout](../../openspec/specs/adaptive-layout/spec.md) and [room for the chat](../../openspec/specs/chat-assistant/spec.md#requirement-room-for-the-chat).

## Show the right state

First ask what is known. A missing answer cannot establish that the collection is empty. Follow [the decision guide](recovery.md#decide-what-to-show) when someone expects to find their work.

| What is known | What appears | Next step |
| --- | --- | --- |
| Waiting for the first answer | Shapes of the expected size or `Loading.tsx` | Replace in place when it arrives |
| Waiting for the network | `NoConnection.tsx` where content is missing. Keep loaded photos | Resume loading automatically |
| Loading failed | `LoadFailed.tsx` at the affected list or panel | Try again |
| Some photos are loaded | Keep them usable. Say how much is loaded and which totals can still change | In the library, explain why Select all must wait |
| All entries are hidden or all projects are archived | Name the reason and the place | Show hidden temporarily or follow the link to the archive |
| The collection is empty | `EmptyState.tsx` with a first step such as Import photos | Start the task without search or filters |
| Filters hide all results | `NoResults.tsx` with the filters still in reach | Clear filters |
| The action succeeded | Changed content and, where useful, a short `NoticeBar.tsx` | Undo or continue working |
| Sending failed | A lasting error where the action happened. Preserve the work | [Retry or let Arciva send saved edits](patterns.md#sending-and-saving) |

## Two photos in the library

Use three unpaired test photos on a test server. Move two to the trash, leaving the third where it is. This is a direct action. [Asking the assistant](agents.md#decisions) has an extra decision.

1. **Enter selection.** Choose **Select**. On a phone the action bar replaces navigation. On a desktop the actions appear by the count as photos are selected. Keep the grid still.
2. **Check the scope.** Choose two photos. Their marks, the announced “2 selected” and the targets of the command agree (SEL-9). The keyboard route in the library is Tab to the grid, arrows to move and Space to select. Enter opens a photo.
3. **Act.** Choose **Move to trash**, in **More** if space is tight. The two photos leave the grid at once. The third stays. Disappearance alone does not establish that the server accepted the change.
4. **Recover.** If the request fails, both photos come back selected. The error stays with **Try again**. Retry acts on those same photos. On success the notice offers **Undo**. Later, **Restore** in Trash brings them back to the projects they belonged to.
5. **Check the edges.** Repeat with the last two photos. The empty page must leave Undo in reach. In Trash, **Delete for good** is a separate, irreversible action with a question first.

Try the [same path from the names and states alone](agents.md#reading-the-screen). The behaviour comes from [photo-library](../../openspec/specs/photo-library/spec.md), [keyboard-shortcuts](../../openspec/specs/keyboard-shortcuts/spec.md) and [photo-trash](../../openspec/specs/photo-trash/spec.md). [Library.test.tsx](../../frontend/src/pages/__tests__/Library.test.tsx) exercises the selection, failure and retry.

## Exposure in a project

“Make this photo brighter and keep the others as they are.” Open **Edit → Light → Exposure** with the whole photo active. Keep the photo in sight beside the controls on a desktop and above them on an upright phone. Before touching the slider, check the **Edit all** switch (EDIT-20).

| Three photos selected | What changes | How to tell |
| --- | --- | --- |
| Edit all off | Only the open photo | “Edit all 3 selected photos” is unchecked |
| Edit all on, open photo among the three | Three photos | The checked switch already gives the count |
| Edit all on, a fourth photo open | Four photos | The panel adds “Changes apply to 4 photos.” |

Keep the three selection marks when browsing. A slider, a look, **Turn right** in **Edit** and **Reset 4 photos** all include the fourth photo. Return to one of the three and the extra hint disappears. **Undo** still restores the photos of the original step (SEL-9, EDIT-20).

For this task, leave **Edit all** off. Drag the [slider](interactions.md#a-slider) or reach it with Tab and adjust it with the arrow keys. The preview follows the change. On release the full preview replaces it in place and the filmstrip catches up. Hold **B** or the comparison button to check the original exposure with the same crop. Releasing it restores the edit. One **Undo** takes back the whole drag.

If the connection drops, the edit stays visible. Show the number of unsaved photos in the header and let Arciva send the change when it can (SAVE-9). A preview proves that the edit is visible. Only confirmation establishes that it reached the server. See [photo-adjustments](../../openspec/specs/photo-adjustments/spec.md#requirement-say-what-a-change-applies-to) and [the scope checks](../../frontend/src/features/workspace/__tests__/QuickFixPanel.test.tsx).
