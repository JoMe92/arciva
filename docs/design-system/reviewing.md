# Reviewing

How to check the interface against the design system, and how to write down what is found. For people and for coding agents.

A review compares what is on the screen with the [rules](rules.md). It does not collect opinions: every finding names the rule it breaks, by its number. If something feels wrong and no rule fits, the design system has a gap, and the review says so.

Use the [change brief](development.md#change-brief) to identify what must remain unchanged. For each affected platform, report [what you actually tried](inclusion.md#evidence-by-platform), including any [interruption](platforms.md#interruptions-and-return) or [change of account](trust.md#review-with-two-accounts) that could change the result.

See the [application review](review-2026-12-30.md) for a worked example. Generate the [interaction inventory](../../tools/ux-audit/README.md#inventory) before choosing journeys. Pair each entry with its opening task, the last point at which the person can change their mind, and the result they can verify. Include hardware and service boundaries. Mark evidence as observation, controlled test or trace and record any step still waiting for a device.

## Two kinds

| | Short review | Full review |
| --- | --- | --- |
| When | Every pull request that changes what a user sees | Before a release with new screens, after a larger change, or when using the app feels wrong somewhere |
| Who | The author, before asking for a review of the code | Somebody who did not build it |
| What | The changed views, with the [checklist](README.md#checklist) | Whole tasks from beginning to end, on all [screens](screens.md) they touch |
| Result | A line in the pull request: what was looked at, on which sizes | A report, and entries in the [findings](findings.md) |

## Before you look

1. **Take the right state.** Review the branch that will be changed, usually `develop`, and write its commit into the report. A review of an older checkout finds what is repaired already.
2. **Read the specification** of the area in [openspec/specs](../../openspec/specs). What is specified is not a finding. If the specification itself seems wrong, propose a change in `openspec/changes`.
3. **Use a test instance** with test photos, never a real library. Pictures in a report or a pull request must not show photos of users: the repository is public.
4. **Run what a computer can check**, so that your eyes are free for the rest:

   ```bash
   pnpm --filter ./frontend test --run   # every rule with a test as its check
   node tools/ux-audit/audit.js out   # all seven viewports
   ```

   The [audit](../../tools/ux-audit/README.md) checks the expected view before each picture. For example, the library and the project grid must show a photo, and the Color tab and tool must both be active in Edit (KEY-12). Count a failed step and any that follow it on that screen as unchecked. Run that size again after resolving the failure.

   Check horizontal overflow and controls outside the screen at each width, including 1024 px (LAY-14). Check what a fixed footer can hide inside a dialog. For a single [social media image](screens.md#social-media-image), open the dialog on a phone in both orientations. At the usual text size the preview, five formats, background colours and the primary action must be in sight before scrolling (SCREEN-11). At 200 % check that every control can be reached and retains visible focus. On touch screens examine every target reported below 44 px in either direction (SPACE-2). Check the whole area that accepts a tap, including any label or invisible extension.
5. **Open the gallery** at `/design-system.html` beside the app. Compare the same state and [try the way back](recovery.md#try-both-sides-of-the-action). Check the result and where focus lands after a control disappears.

## Where to look

Every size and theme that [LAY-14](rules.md#frame-of-a-page) names: 360 and 390 px wide, 844×390 (phone on its side), 1024 and 1440 px, each in the light and the dark theme. On a desktop also with the assistant open (LAY-13), with the keyboard alone (KEY-1), and once with text at 200 %.

**How to set 200 %:** with the size of letters of the browser itself: in Chrome under **Settings → Appearance → Font size → Customize**, 32 instead of 16. A script with Playwright does it through the DevTools of Chromium, before the page is opened: `Page.setFontSizes` with `{ fontSizes: { standard: 32, fixed: 32 } }`. The headless browser does not read the setting from its profile. A style on the page, such as `html { font-size: 200% }`, is not the same: `@media` with `rem` does not notice it, and you review a layout that nobody ever gets. The zoom of the browser is another thing as well.

Repeat the change with **Projects** and **Library** already open at 1440 px (LAY-1, LAY-14). Check the navigation immediately, then shrink the window to 360 px and widen it again. It stays at the bottom at 200 % and returns to the header at 1440 px when the text returns to 100 %. At 1024 px with normal text, check the last menu button in German with **Assistenten einrichten** available.

**Fonts:** look with a normal font for texts. A small server such as a Raspberry Pi has none and takes a wide one instead, so that words seem to be cut that fit everywhere else. Install Liberation Sans (`fonts-liberation`), and check with `fc-match sans-serif`.

Walk through tasks, not through pages. A task is what somebody came for:

- Import a folder and wait until the photos are there
- Go through 50 photos and rate them
- Choose 12 photos, export them, share them
- Edit one photo with sliders, a crop and a layer, and take a step back
- Find a photo from last year in the library
- Change a setting and come back
- Open a photo book with at least three pages, go to the last one and back, choose a small photo by name and return to the page

Do each one also with something going wrong: without a connection, with a slow one, with a file that cannot be read, and by leaving in the middle.

On a [first visit](screens.md#logging-in), delay the account check. No password field should appear. Interrupt it, try again and verify the first form on a new server and one with an account. Check the password manager hint and whether the keyboard opens on a phone (SCREEN-13).

In a project, select two photos and tab to each divider. Resize it, collapse it, try the arrow towards the closed side, then reopen it. The focus, photo and selection stay put (SCREEN-9). With a brush active, check the bracket keys on a layout that uses AltGr. Only the brush size should change (LAYER-5).

In the [draft editor](screens.md#draft-editor), leave a page notice open at 360 × 640. Repeat at 200 % with German text. Check that the page has a visible preview and that Undo, Redo and all three page controls fit. Choose a tiny or covered photo and check that **Done** brings the page back into view. Open the page overview and export dialog in both orientations (SCREEN-12).

Repeat the critical step using only [roles, names and states](agents.md#reading-the-screen). Try it in English and German. If the task is available through chat, compare the target, the decision and the result with the direct route. For example, [moving two photos](designing.md#two-photos-in-the-library) requires a question only on the chat route.

## What to ask

The rules with **Eye** as their check need a person. These questions lead through them in the order in which a screen is met.

| Question | Rules |
| --- | --- |
| Do I know where I am, how to get back and which photo I was looking at? | P8, LAY-4, LAY-5, NAV-2, NAV-8 |
| Is everything where the [screen](screens.md) says it is, and at the same place as on the other screens? | SCREEN-1 to SCREEN-14, LAY-9, LAY-11, LAY-12 |
| Does something move away while I press it, or after it? | LAY-17, FB-4 |
| Is there a second button or a second value for the same thing, and how many levels lead to it? | LAY-18, LAY-19, FORM-17, FORM-18 |
| What is the one main thing I can do here? | P2, BTN-1, BTN-3, LAY-8 |
| Does every button say what it does, and what it works on? | BTN-4, BTN-6, BTN-8, SEL-6, WORD-4 |
| Can I identify the control and check the same targets before a change, after an error and on retry, without relying on position? | KEY-10, KEY-12, SEL-5, SEL-9 |
| Does one edge group the content, with distinct focus and selection? | LIST-3, LAY-16, BTN-9, KEY-3 |
| Does one click have one result? Try a menu row, a native choice and a disclosure using [the example](controls.md#check-the-path) | MENU-5, MENU-10, MENU-12, FORM-20 |
| Is every entry of a menu in the menu where I look for it? | MENU-1, MENU-5, MENU-6, MENU-7 |
| Can I do the same with mouse, finger and keys? | P3, INPUT-1 to INPUT-9, KEY-1, KEY-5, KEY-6 |
| Does the photo stay the most important thing? | P1, PHOTO-1, PHOTO-2, PHOTO-3 |
| While I edit, do I see which photos and layers a slider changes, and can I take it back? | EDIT-1 to EDIT-20, LAYER-1 to LAYER-16 |
| Did the app answer my press at once? | FB-1, SAVE-1, SAVE-2 |
| If it takes long: do I see how far it is, can I go on, and can I stop it? | FB-2, FB-3, FB-5, FB-13 |
| Does something appear by itself, or cover what I need? | DLG-3, FB-5, FB-9, PHOTO-2 |
| If it fails: is everything still there, and do the words help? | SAVE-3, SAVE-4, SAVE-6, FB-7 |
| Is it clear which work is kept locally and which failed action needs a retry? | SAVE-5, SAVE-9, FB-18 |
| Am I asked before something is gone for good? Can I undo a reversible action? | P4, UNDO-1, UNDO-2, UNDO-4, DLG-4 |
| Can I tell what comes from the AI? | P5, AI-1, AI-2, AI-3 |
| Does the assistant refer to the current photo or dialog, protect private input and use the names I see? | AI-9, AI-10, AI-11, DLG-12 |
| Does it leave decisions to me and say what changed, even if I stop it? | AI-12, AI-13 |
| Does a state have more than a colour? | P6, SEL-4, FB-8 |
| Does it look like the rest of the app? | BTN-2, BTN-7, TEXT-1, SHAPE-1, SPACE-1, COL-1, ICON-2 |
| Are the words the ones the app uses everywhere? | WORD-1, WORD-3, WORD-7 |

## Writing a finding

One finding is one thing that one change repairs. Write it so that somebody who was not there can see it again:

| Part | Content |
| --- | --- |
| Where | Screen, size, theme, and the steps that lead there |
| What | What is on the screen, in one or two sentences. No guess about the cause |
| Expected | What the rule asks for |
| Rule | The number. Several, if several are broken |
| Weight | *High* – somebody cannot go on, loses something, or is misled. *Medium* – costs time or trust. *Low* – looks untidy |
| Proposal | Optional. Where to repair it: the component or class that all places use |

> **Where:** Project, 1440 px, an import of 20,000 photos is running.
> **What:** The card of the import has a "×". Nothing says whether it stops the import or only hides the card.
> **Expected:** A control that only hides says so, and does not look like one that stops.
> **Rule:** FB-13. **Weight:** High, because people do not dare to press it, and the card covers the panel (FB-5).
> **Proposal:** Make the card the popover of the button in the header.

What is **not** a finding:

- **Taste without a rule.** "I would make it blue" is a proposal to [change the design system](README.md#changing-the-design-system), and is decided there for all places at once.
- **No rule fits, but a principle is broken.** Write the finding with the principle (P1 to P8), and propose the rule that is missing. These are the most valuable findings: the next review has a number for it.
- **What the specification demands.** See above.
- **What another application does.** It can be a reason for a proposal, with a source. It is not a rule.

## The report of a full review

```markdown
# Review: <area>, <date>

State: `develop` at <commit>. Looked at: <tasks>, on <sizes and themes>.
Not looked at: <what is missing, and why>.

| No. | Weight | Where | What | Rule | Proposal |
| --- | --- | --- | --- | --- | --- |
| 1 | High | … | … | FB-13, FB-5 | … |

## Gaps in the design system
<what felt wrong and has no rule yet, with a proposed rule>

## Not checked
<what was only read in the code, or could not be tried>
```

Say honestly what was only read in the code and not seen on a screen.

## After the review

Every finding goes the way of [When you find something](README.md#when-you-find-something): into the [findings](findings.md) with its rule, repaired at the source, and guarded by a test. A finding that is decided against stays in the list with the reason, or its rule is [given up](rules.md#given-up), so that the next review does not find it again.
