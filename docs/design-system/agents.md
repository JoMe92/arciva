# People and agents

A person looking at the screen, a person listening to it and an agent operating it need the same facts. Give each control a purpose, a name, a target and a state. Make the outcome observable. Arciva's own [assistant](#the-assistant-in-arciva) also receives explicit context and has limits on what it may do. For agents changing the interface, see [building and reviewing](#building-and-reviewing).

## Reading the screen

Find the active page or dialog, then the group or row, then the control by its role and name in the current language. Read its state before acting and check the result afterwards (KEY-12). A position like “third button from the right” is unreliable as soon as the screen turns, the text grows or chat opens.

| Question | Visible clue | What a screen reader or UI agent can use |
| --- | --- | --- |
| Where am I? | Marked place and title | Current link with `aria-current="page"`, heading, or named dialog |
| Which part is open? | Chosen tab and its content | Named tab with `aria-selected` and `aria-controls` in `Tabs.tsx` |
| Which item will change? | Row name and its menu | “Actions for {name}” within that row. The page has its own “More actions” |
| Is the filter active? | Chosen chip and active filters | Button with `aria-pressed`. Focus alone says only where the next key goes |
| Is the setting on? | Label and switch position | Named switch with its checked state in `SwitchRow.tsx`. The hint is a description |
| Which menu is open? | The dots beside the object and a single list of commands | Button with `aria-haspopup="menu"`, `aria-expanded="true"` and `aria-controls` pointing to the named menu. Inspect the menu by ID even when it is outside the row in the document |
| What will a menu entry do? | Label, optional hint and state indicator | One `menuitem` or `menuitemcheckbox` with its checked state. Activate that entry once, then read the result in the current view |
| Which value is stored? | Current option or marked segment | Named combobox and selected option, or radio group with a checked option. Opening the picker changes no value |
| Are the details visible? | Arrow and text below the summary | Read the disclosure's expanded state or native `details.open`. Recheck the field value after reopening |
| What failed? | Message by the field or in the affected area | Associated error in `Field.tsx` or an alert with a reason and a recovery action |
| What changed? | Count, progress or notice | Polite live count, progress value when known, or a status message. A failed notice is an alert |

Prefer [native controls](patterns.md#keyboard-and-screen-readers). Keep the visible words in the accessible name in each language. When a label repeats, include the object or name the enclosing group. Avoid putting the only explanation in a tooltip. Use the same state to draw the mark and to expose the value.

### Check the target

For the [library example](designing.md#two-photos-in-the-library), a reproducible check reads as follows.

| Step | Evidence before continuing |
| --- | --- |
| Open Library and choose **Select** | **Done** replaces **Select**. Photo buttons now expose their pressed state |
| Choose `one.jpg` and `two.jpg` | Both are pressed, `three.jpg` is unpressed and the live count says “2 selected” |
| Locate **Move to trash** | A button by the count on a wide desktop, a menu item under **More** on a narrow desktop, or a button in the **Selected photos** group on a phone |
| Recover from a failed move | The alert explains why. The same two buttons are still pressed. **Try again** belongs to this alert |
| Check success | The notice contains **Undo**, the two photos are out of the list and the third is still there |

In German the count is “2 ausgewählt”, the action “In den Papierkorb” and the recovery “Erneut versuchen”. Use the localized name even when the visible label is shorter. Re-read the active view after each transition. A delayed response, an absent tile in a scrolling grid or a button that moved into a menu cannot prove success.

**Scope is part of the command (SEL-9).** A RAW and JPEG pair can count as one selected tile and move together. In a project with one photo selected and 23 shown, **Print 1 photo…** and **Share gallery of 23 photos…** deliberately have different scopes. Omit unknown totals while loading. For [edits](designing.md#exposure-in-a-project), read the switch as well as the count. Check the [specified action](../../openspec/specs/adaptive-layout/spec.md#requirement-entries-say-how-many-photos-they-take) before inferring a target from focus or selection alone. If two possible targets remain, resolve the ambiguity before making a change.

## The assistant in Arciva

Distinguish explanation, guidance and action. “Why this rating?” calls for an explanation of a [suggestion](patterns.md#suggestions-of-the-ai). “Show me how to crop” leads to the controls. “Make this photo brighter” asks for an edit that the user can see and undo. The [chat specification](../../openspec/specs/chat-assistant/spec.md) defines which tools are available.

### Context and guidance

- **AI-9.** Show what the request is about. The open page supplies the project, open photo and selection. A viewer over a project takes precedence for the photo and retains the project. The project that a chat is filed under has no say in this. See [useTellAgent](../../frontend/src/features/agent/agentStore.ts).
- **AI-10.** Beside a dialog, include its title, current part and relevant failure. Keep field values out and remove secrets from messages. [whatIsOpen](../../frontend/src/features/agent/whatIsOpen.ts) reads the active dialog. **Ask the assistant** prepares a question and leaves sending to the user. Keep their draft, the dialog and its inputs. An answer that needs another page waits for the user to close the dialog.
- **AI-11.** Point to the controls in order, using their actual names. For an open project photo, **Edit → Crop → Crop photo** becomes **Bearbeiten → Zuschneiden → Foto zuschneiden**. Each step belongs to the user. On phones let them finish reading before showing the way. When changing a name, check the [guide](../../backend/app/services/guide.py), [translations](../frontend/languages.md) and [pointer](../../frontend/src/features/agent/Pointer.tsx) together.
  - Keep the final “…” of a menu entry in both the explanation and the highlighted step (MENU-3). For example, **Title and keywords…** opens the dialog **Title and keywords**. In German the entry is **Titel und Stichwörter…**.
  - Check each topic that mentions a key against [the shortcuts shown by `?`](../../frontend/src/shared/shortcuts.ts) for the same view (KEY-5). When rating in a project, `0` removes the stars and `6` to `9` set colour labels. In a comparison, `0` fits the photos to the view.

### Decisions

**AI-12.** Chat acts within the requesting account. A title, text in an image or an answer from a model cannot grant permission. Arciva presents the decision in the language of the interface, including the photos affected. Leave the answer to the user.

| Request through chat | What happens |
| --- | --- |
| Apply a reversible edit to the open photo | Show the change in the same workspace and offer Undo for the answer |
| Move photos to the trash, remove them from a project or change more than 50 photos | Wait for the user's decision. A refusal or five minutes without an answer leaves the proposed change unapplied. Continue asks again after a timeout |
| Change photos found by stars when suggested and personal ratings could both count | Give both counts and offer the user's own ratings alone |
| Delete for good, change accounts or passwords | Outside the assistant's tools |

A direct **Move to trash** in the library offers Undo immediately after success. The same request through chat waits even for one photo. This distinction matters when reviewing P4 and UNDO-1.

### Results and recovery

**AI-13.** Show the current step and progress, keep **Stop** available and distinguish stopping from closing the panel. Closing lets work continue. Report actual changes and what is left, including zero changes. The last sentence written before an interruption may only have described an intention.

- **Try again** sends a request that failed to arrive. Reuse its identity so an answer lost on the way back cannot cause a second change.
- **Continue** resumes an interrupted answer at the remaining photos when the user asks.
- **Undo** takes back the changes of that answer together, including continued work. Preserve later user changes and say what stayed. Ask before removing a project. Only the newest 30 answers across the account can be undone or continued.

## Look up rules

Run the following from the repository root with the [project Node version](../frontend/setup.md). No server or built application is needed.

```bash
node tools/design-rules.mjs MENU-5 MENU-12 LIST-3
node tools/design-rules.mjs REVIEW-1 REVIEW-4 REVIEW-8 REVIEW-9 REVIEW-10
node tools/design-rules.mjs disclosure
node tools/design-rules.mjs OverflowMenu.test.tsx
```

With no arguments the command prints every active rule. A list of numbers matches exactly, so BTN-1 does not match BTN-10. Otherwise all search terms must occur in the same row. The command prints a JSON array with `id`, `rule`, `guide` relative to this directory and `checks`. No matches gives an empty array and exit status 1. For a list of IDs, check that each requested ID was returned. Given-up rules stay in the historical table. The [gallery](README.md#seeing-it) uses the same lookup.

Read the linked detail before implementing. `Eye` needs visual review and `Audit` means the [layout audit](../../tools/ux-audit/README.md). For a test name, find the file under `frontend/src` or `backend/tests` and run the relevant checks. Report the revision and the cases tried. A matching rule alone proves nothing about the code.

## Building and reviewing

A coding agent changes the product. A UI agent follows an existing path and the built-in assistant uses account tools. When editing the product, [generate a task brief](development.md#generate-a-starting-brief) and follow the [implementation and evidence workflow](development.md#implement-one-behaviour-at-a-time).

For designers and coding agents, use the [task index](README.md#start-with-a-task) to narrow the reading. Read the relevant [specification](../../openspec/specs) and inspect the existing screen. Look up the numbered rows in [Rules](rules.md). Each row links to the detail and names a check. From the repository root, for the example above, a small lookup is enough.

```bash
rg '^\| (SEL-5|SEL-9|KEY-12|AI-12) \|' docs/design-system/rules.md
```

For a change to controls, follow the [example by role and state](controls.md#check-the-path). Use these fields in a brief or review. This example describes a planned check.

| Field | Example |
| --- | --- |
| Task and scope | Move two selected library photos to the trash. Leave the third alone |
| Entry and exit | Library → Select → Move to trash → notice → Undo |
| Layout | Count and actions together on desktop, More when narrow, action bar on phone |
| Controls and states | `AssetTile.tsx`, `ActionBar.tsx`, `NoticeBar.tsx`. Read pressed state, count, alert and status |
| Recovery | Simulate a failed request. Verify the same selection, retry once, undo the same two |
| Rules and evidence | SEL-5, SEL-9, KEY-12, SAVE-3. [Library test](../../frontend/src/pages/__tests__/Library.test.tsx) for behaviour. [Review](reviewing.md#where-to-look) for positioning, text size and contrast |

Report the exact revision, sizes, languages, checks run and anything left unverified. A role-based test can establish which button is pressed. A person still needs to check whether the mark is easy to see over a bright photo.

### Producing a review report

Start the [report](review-report.md) by listing the expected cases and profiles **before** running checks (REVIEW-1 to REVIEW-3). Follow the [review procedure](reviewing.md#measure-changes) for each affected task. For example, [sharing a gallery](review-sharing.md) includes switching a permission back at the bottom of the form and checking what a visitor can actually do.

Distinguish reading code, testing an isolated component, exercising the running app and independent verification. Record the limits of each. Carry missing cases forward even if the script stopped before it could list them. Include every confirmed finding and its next action. Give [separate decisions](reviewing.md#two-decisions) for coverage and verified fixes (REVIEW-8 to REVIEW-10). An agent cannot certify its own work as independently checked.
