# Reviewing

A review answers two questions. **What did we actually check? Which problems have we fixed and verified?** A complete report can still have open findings. State both answers up front and name the revision each applies to.

Start with the [report template](review-report.md) and the [ten review rules](rules.md#ux-and-ui-reviews). See [sharing a gallery](review-sharing.md) for a task with dependent fields, a scrolling dialog and a second person affected by the result.

Use the [change brief](development.md#change-brief) to identify what must remain unchanged. For each affected platform, report [what you actually tried](inclusion.md#evidence-by-platform), including any [interruption](platforms.md#interruptions-and-return) or [change of account](trust.md#review-with-two-accounts) that could change the result.

See the [application review](review-2026-12-30.md) for a worked example. Generate the [interaction inventory](../../tools/ux-audit/README.md#inventory) before choosing journeys. Pair each entry with its opening task, the last point at which the person can change their mind, and the result they can verify. Include hardware and service boundaries. Mark evidence as observation, controlled test or trace and record any step still waiting for a device.

## Two kinds

| | Short review | Full review |
| --- | --- | --- |
| When | Every pull request that changes what a user sees | Before a release with new screens, after a larger change, or when using the app feels wrong somewhere |
| Who | The author, before asking for a review of the code | Someone who did not build the feature |
| Scope | The changed task, its entry and exit, and every affected use of shared controls | Every task in a named area, including adjacent views and roles, or the whole application |
| Record | In the pull request, list the cases, sizes, evidence, findings and gaps using the [checklist](README.md#checklist) | A [report](review-report.md) and entries in the [findings](findings.md) |

Use the same criteria for a claim of completeness in either kind. Keep the scope in the title. A complete review of one area says nothing about the rest of the app.

## Plan the review

**REVIEW-1.** Record the branch, commit, local changes, build, design system revision and date. Review the version that will change, usually `develop`. Read the relevant [specifications](../../openspec/specs) first. Use an isolated test instance with synthetic data. Keep real photos, account details, passwords, keys and private links out of reports, recordings and logs.

Before the first run, compare the [screens](screens.md), routes, dialogs, menus, panels, [open findings](findings.md#open) and previous gaps with what is reachable in the application. Include controls revealed by selection, permissions, account type, feature settings and connected services. Map every item to one or more cases. For a full review, have a second person check for omissions. Keep the original inventory and log additions or changes of scope. An unavailable service leaves a gap.

### Plan the cases

**REVIEW-2.** For each case, write down the role, starting data, entry, action, expected change, what must stay the same, way back and relevant [rule numbers](rules.md). Include alternate entries when they change the target, defaults, permissions or return path. Assign the required [profiles](#where-to-look) before running the cases.

- Try every preset and branch with dependent controls. Exercise related choices together and in different orders, including conditions that depend on three or more values.
- For independent options cover every valid pair of values. For permissions, publication, cost and data loss cover every distinct outcome, including refusals. Explain any equivalent states grouped together. See the [24 permission combinations](review-sharing.md#permission-combinations).
- In a full review give an independent participant the goal alone. Record detours, wrong predictions and requests for help. Add reproducible cases for what you discover.

## Before you look

Run the [project checks](../contributing/conventions.md#checks). For a full review run the frontend tests and the [layout audit](../../tools/ux-audit/README.md) with its test instance configured.

```bash
pnpm --filter ./frontend test --run
node tools/ux-audit/audit.js ux-audit-output
```

The audit runs at seven viewport sizes. Check the expected view, role and state before each picture. For example, the library and project grid must show a photo, and the Color tab and tool must both be active in Edit (KEY-12). Count only the paths and sizes the audit reaches. If a step fails, mark that step and its dependent checks blocked. Repeat them at the same size after the fix and cover missing paths and sizes separately.

Check horizontal overflow and controls outside the screen at each width, including 1024 px (LAY-14). Check what a fixed footer can hide inside a dialog. For a single [social media image](screens.md#social-media-image), open the dialog on a phone in both orientations. At the usual text size the preview, five formats, background colours and the primary action must be in sight before scrolling (SCREEN-11). At 200 % check that every control can be reached and retains visible focus. On touch screens examine every target reported below 44 px in either direction (SPACE-2). Check the whole area that accepts a tap, including any label or invisible extension.

Open the [component gallery](README.md#seeing-it) at `/design-system.html` beside the app. Compare the same state and [try the way back](recovery.md#try-both-sides-of-the-action) in the running application. Check the result and where focus lands after a control disappears.

For a [first visit to a shared gallery](../../tools/ux-audit/README.md#first-visit-to-a-shared-gallery), start the local development server and run the visitor audit with synthetic photos (PHOTO-12).

```bash
ARCIVA_URL=http://127.0.0.1:5173 node tools/ux-audit/visitor.js
```

## Where to look

**REVIEW-3.** A profile describes the environment for one run. Record the actual viewport width and height in CSS pixels, platform, browser, input, language, theme, text size, network, account and enabled features. Mark any simulation. Use the target device for device-specific behaviour.

| For each affected view or task | Required checks |
| --- | --- |
| Layout | Inspect the default and fullest valid states at 360 and 390 px wide, 844 × 390, 1024 and 1440 px, each in light and dark themes (LAY-14). Include both a short window and room for the dialog to grow. |
| Interaction | Run each relevant transition on a phone and desktop and repeat where landscape changes the controls. Try touch, mouse and the entire keyboard path, including focus and return (KEY-1, KEY-3). |
| Language and accessibility | Repeat critical steps in English and German using [roles, names and states](agents.md#reading-the-screen). Check long labels, empty, single and many items, reduced motion and critical announcements with a screen reader. |
| Available room | Try 200% browser text on narrow and wide screens, the assistant alongside the task (LAY-13) and the on-screen keyboard where applicable. Check what fixed bars can cover. |

**How to set 200 %:** with the size of letters of the browser itself: in Chrome under **Settings → Appearance → Font size → Customize**, 32 instead of 16. A script with Playwright does it through the DevTools of Chromium, before the page is opened: `Page.setFontSizes` with `{ fontSizes: { standard: 32, fixed: 32 } }`. The headless browser does not read the setting from its profile. A style on the page, such as `html { font-size: 200% }`, is not the same: `@media` with `rem` does not notice it, and you review a layout that nobody ever gets. The zoom of the browser is another thing as well.

Repeat the change with **Projects** and **Library** already open at 1440 px (LAY-1, LAY-14). Check the navigation immediately, then shrink the window to 360 px and widen it again. It stays at the bottom at 200 % and returns to the header at 1440 px when the text returns to 100 %. At 1024 px with normal text, check the last menu button in German with **Assistenten einrichten** available.

**Fonts:** look with a normal font for texts. A small server such as a Raspberry Pi has none and takes a wide one instead, so that words seem to be cut that fit everywhere else. Install Liberation Sans (`fonts-liberation`), and check with `fc-match sans-serif`.

## Measure changes

**REVIEW-4.** For every control that changes the display, options or permissions, exercise the change in both directions. Compare [what stays in place](patterns.md#what-stays-in-place) with what the user asked to open.

1. Position the control before measuring. Repeat at the top, middle and bottom of the scroll area wherever it is reachable. Keep the pointer still and prevent the test driver from scrolling or refocusing between samples.
2. Record the control and next independent action relative to the viewport and the scrollable content. Capture the scroll offset, target under the pointer, focus, active values, panel bounds, header and footer. Use CSS pixels and the same edge each time.
3. Compare the state before the press, during the change, once settled and after the last reply. Use frames or a recording to catch temporary movement. Repeat with delayed data.
4. Fill revealed fields, switch off and back on, change a neighbouring value and reverse the order. Check which values survive, which are inactive and what is submitted. Cancel, reopen and check again.

An ordinary choice keeps the trigger and unrelated controls in place (LAY-17). Reserve room for incoming content (FB-4). Hide inapplicable fields and retain their values (FORM-18). An explicit disclosure may push content below it while the trigger and content above stay put. Record unexpected movement even if the final frame looks correct. Distinguish intentional focus changes and growth of the scrollable content from a moving target. Use the [measurement sheet](review-sharing.md#measuring-movement).

## Check visual order

**REVIEW-5.** Review the default, most common and longest valid variants separately. Include mutually exclusive branches. Ask the reviewer to explain the task, scope, current values, consequence of the main action and way back from the visible screen. Repeat after scrolling. Record which wording or grouping caused a wrong answer.

- Can the person locate the main action and tell it apart from a selected value (BTN-1, DLG-6)?
- Do headings, [spacing](foundations.md#distances) and dividers separate decisions? Compare the 16 px between form fields with the 24 px between sections. Check for repeated frames and unrelated fields that look like one group (LAY-15, LIST-3).
- Can the common task be completed without working through every optional detail? Are active values, consequences and errors still visible when details are collapsed (DLG-1, LAY-18, FORM-20)?

Passing component tests cannot answer these questions. Tie each problem to a specific action and the rule or principle that explains its impact.

## Verify the effect

**REVIEW-6.** Before committing a change, ask what the person expects. Compare the visible labels, summary and accessible states with the request, the saved state after reopening and the result for each affected role. Check both allowed and denied actions in separate test sessions. A simulated submission leaves persistence and recipient access unverified.

Change a preset, override one value, undo the override and switch presets. Check for misleading descriptions and unexpected side effects (P5, FORM-17, KEY-12). An unintended permission is a high finding that blocks acceptance of that task. If the specification requires coupled choices, check whether the interface explains them before the decision.

## Try recovery

**REVIEW-7.** For each task exercise the applicable empty, loading, slow, offline, invalid input and refusal states. Interrupt the operation, change the target before an answer arrives, submit twice, cancel and retry. Verify that focus, inputs, selection and target survive as intended, that the error explains the next step and that a retry produces the intended result exactly once (FORM-2, FB-7, FB-18, SAVE-3, SAVE-5).

Examples for a full review include these tasks.

- Import a folder and wait until the photos are there
- Go through 50 photos and rate them
- Choose 12 photos, export them, share them
- Open a shared link as a new visitor. Check that a single portrait fits in full and opens before you scroll. With a series, open a photo, clear an empty filter and send a selection. At 360 px, check the German button and a long recipient name in the confirmation (PHOTO-12, FB-12, BTN-1, WORD-8)
- Edit one photo with sliders, a crop and a layer, and take a step back
- Find a photo from last year in the library
- Change a setting and come back
- Open a photo book with at least three pages, go to the last one and back, choose a small photo by name and return to the page

Repeat each task offline, on a slow connection and with an unreadable file. Leave midway and return to check what the app kept.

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
| Does the photo stay the most important thing? | P1, PHOTO-1, PHOTO-2, PHOTO-3, PHOTO-12 |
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

## Report coverage

**REVIEW-8.** Keep one result for every planned case and profile on each revision. Use the [report template](review-report.md#coverage) to reconcile the plan with the run log. Keep unstarted cases, including those after a script stopped. Record observations even if another failure blocks the rest of the case. Investigate unclear observations before closing the report.

## Writing a finding

Register every confirmed issue in the [findings](findings.md), including minor problems and those fixed during the review. Reuse an existing D number where appropriate. Give independently fixable problems separate numbers. Link all affected locations and cases to the same underlying problem. Keep the original evidence.

| Part | Content |
| --- | --- |
| Where | Screen, size, theme, and the steps that lead there |
| What | What is on the screen, in one or two sentences. No guess about the cause |
| Expected | What the rule asks for |
| Rule | The number. Several, if several are broken |
| Weight | *High* – somebody cannot go on, loses something, or is misled. *Medium* – costs time or trust. *Low* – looks untidy |
| Proposal | Optional. Where to repair it: the component or class that all places use |
| Follow-up | Responsible person, task, due date or target version and observable acceptance criteria |
| Verification | Fix, regression check, integrated revision, independent reviewer and evidence from the repeated cases |

For example, the observation for [D295](findings.md#sharing-a-gallery) describes the movement and its impact.

> At the bottom of the German sharing form at 1440 × 900, switching off photo selection moved the checkbox 98 px down. The footer stayed still. The person could no longer reverse the change at the same pointer position. LAY-17 requires the checkbox to stay under the pointer. Repeat [T04](review-sharing.md#required-cases) to verify the fix.

Personal preferences and examples from other applications can inform a [design proposal](README.md#changing-the-design-system). If a problem violates a [principle](README.md#principles) but lacks a rule, cite the principle and propose the missing rule. If the specification itself causes the problem, record the impact and propose a change in `openspec/changes`. Separate that decision from defects in how Arciva communicates the specified behaviour.

## After the review

**REVIEW-9.** Weight determines order. Every confirmed finding, including a low one, requires a fix.

1. **Open.** Assign the work and define how to tell that the problem is gone. Keep deferred and accepted deviations visible as outstanding. Link duplicates to the original. Preserve the evidence and independent confirmation for any observation ruled out.
2. **In progress.** Reproduce the failure before editing. Find all uses of the same component or logic. Fix the cause and check the other uses.
3. **Implemented.** Link the change and a regression test that fails before and passes afterwards. For a judgement requiring a person, add a permanent, repeatable visual check and record why.
4. **Verified.** Someone independent repeats the original steps, return path and affected neighbouring cases on the integrated revision and records evidence. Only then move the entry to [Repaired](findings.md#repaired). Reopen it if verification fails.

## Two decisions

**REVIEW-10.** Give both decisions in the [report](review-report.md). Record a work item, owner, due date or target version and acceptance criteria for every finding. Flag missing assignments even in a partial report. A merge or a passing test suite alone proves neither decision.

- **Report complete for the named scope** when the inventory is reconciled, every applicable run passed or has a documented finding, all observations are resolved or assigned as findings, each finding has its follow-up and all evidence is current. Otherwise issue a **partial report** with the gaps. A complete report describes coverage and can contain open findings.
- **Fixes accepted** only after complete coverage and independent verification of every confirmed finding on the integrated revision. All affected cases must pass, with regression checks in place. Any outstanding, deferred or unverified issue keeps acceptance open.

If the application changes during or after the review, compare revisions and update the inventory. Mark affected evidence stale and repeat those cases. If the impact is unclear, repeat the entire affected area. Explain any reuse of unaffected evidence. Keep the initial report and append the new revision, results and any new findings.
