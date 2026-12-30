# Design system

Arciva is a workspace for photos. A person should be able to find a photo, work on it and come back to the same place. At each step the screen should tell them **where they are, what will change and how to go back**. Those answers must also be available through the names and states of the controls, so someone using a keyboard, a screen reader or an agent can follow the same steps.

**UX** is the path through a task, including waiting, mistakes and recovery. **UI** is how the screen makes each step clear through its layout, words, controls and feedback. The design system connects the two. The [specifications](../../openspec/specs) define what Arciva does. The [rules](rules.md) define how it should feel and look. [Open findings](findings.md#open) show where the current app still differs.

## Start with a task

Designing a screen? Start with [the task and its layout](designing.md). Using Arciva through an agent? Start with [reading the screen](agents.md#reading-the-screen). Changing the code? Use the [development workflow](development.md#start-from-a-task).

| Task | Start here | Build with | Rules to check first |
| --- | --- | --- | --- |
| Add a destination or a page | [Choose a place](designing.md#choose-a-place) | [Frame](screens.md#the-frame) | NAV-2, LAY-3, LAY-5, SCREEN-1 |
| Arrange a screen for a phone and a desktop | [Make room](designing.md#make-room) | [Layout](patterns.md#layout) | LAY-1, LAY-13, LAY-14, SPACE-2 |
| Set visual priorities | [Guide the eye](designing.md#guide-the-eye) | [Foundations](foundations.md) | BTN-1, COL-1, PHOTO-1, TEXT-1 |
| Choose a button, menu, value or disclosure | [Decide from the result](controls.md#decide-from-the-result) | [Menu](components.md#menu) | BTN-2, BTN-9, MENU-5, MENU-12, FORM-20 |
| Group controls without a second frame | [One frame per group](controls.md#one-frame-per-group) | [Lists and data](components.md#lists-and-data) | LIST-3, LIST-6, LAY-16, KEY-3 |
| Find and open photos | [Library](screens.md#library) | [Grid](interactions.md#a-photo-in-a-grid) | FORM-10, INPUT-2, NAV-8 |
| Present a gallery by link | [Shared gallery for visitors](screens.md#shared-gallery-for-visitors) | [Cards and tiles](components.md#cards-and-tiles) | PHOTO-12, BTN-1, FB-12 |
| Act on a selection | [Two photos in the library](designing.md#two-photos-in-the-library) | [Selection](components.md#selection) | SEL-5, SEL-6, SEL-9, UNDO-1 |
| Edit a photo | [Exposure in a project](designing.md#exposure-in-a-project) | [Editing](interactions.md#editing) | SCREEN-8, EDIT-2, EDIT-5, EDIT-20, SAVE-9 |
| Review a change, an area or the whole app | [Plan the review](reviewing.md#plan-the-review) | [Report template](review-report.md) | REVIEW-1, REVIEW-4, REVIEW-8, REVIEW-9, REVIEW-10 |
| Ask for a value or a decision | [Dialogs](patterns.md#dialogs) | [Fields](components.md#fields) | DLG-7, DLG-10, FORM-2, FORM-8 |
| Handle waiting, failure or an empty list | [Show the right state](designing.md#show-the-right-state) | [Progress](components.md#progress) | FB-7, FB-12, FB-18, SAVE-5 |
| Find work that seems to be missing | [Decide what to show](recovery.md#decide-what-to-show) | [Empty page](components.md#empty-page) | FB-16, FB-19, FB-20, KEY-13, LAY-10 |
| Name a control or expose its state | [Reading the screen](agents.md#reading-the-screen) | [Wording](patterns.md#wording) | KEY-4, KEY-10, KEY-12, WORD-2 |
| Guide someone or act through chat | [The assistant](agents.md#the-assistant-in-arciva) | [Chat panel](components.md#assistant) | AI-9, AI-10, AI-11, AI-12, AI-13 |
| Compare a platform convention | [Apple decisions](apple-hig.md#foundations-and-platforms) | [Space and input](platforms.md#space-and-input) | P1, P3, LAY-1, INPUT-1 |
| Build with a coding agent | [Start from a task](development.md#start-from-a-task) | [Change brief](development.md#change-brief) | BUILD-1, BUILD-7, BUILD-8 |
| Choose a presentation | [Choose a surface](platforms.md#choose-a-surface) | [Dialogs](patterns.md#dialogs) | DLG-1, DLG-3, DLG-4, KEY-4 |
| Continue after an interruption | [Interruptions and return](platforms.md#interruptions-and-return) | [Saving](patterns.md#sending-and-saving) | BUILD-8, SAVE-9, NAV-8 |
| Support different ways to perceive and act | [Ways to act](inclusion.md#ways-to-act) | [Platform checks](inclusion.md#evidence-by-platform) | INPUT-1, KEY-9, KEY-14, WORD-12 |
| Ask for access or introduce a feature | [First use](trust.md#first-use-and-accounts) | [Photo access](trust.md#access-to-photos) | TRUST-1, TRUST-3, DLG-3, FORM-1 |
| Explain an automatic analysis | [AI and data](trust.md#ai-and-data) | [Suggestions](patterns.md#suggestions-of-the-ai) | TRUST-1, AI-3, AI-7 |
| Export, print or share | [Media and output](platforms.md#media-and-output) | [Sharing and revocation](trust.md#sharing-and-revocation) | P4, KEY-14, TRUST-2 |

## Reference

| Page | Answers |
| --- | --- |
| [Desktop and Android walkthrough, 30 December](review-device-2026-12-30.md) | Which steps were exercised on hardware, which defects were reproduced, and what still needs acceptance? |
| [Application review, 30 December](review-2026-12-30.md) | What did someone encounter across the app, how can I reproduce it and which paths still need a device? |
| [Apple guidance and Arciva decisions](apple-hig.md) | Where do we follow Apple, adapt a pattern or add a rule? |
| [Developing an interface change](development.md) | How does a developer or coding agent turn a task into a verified patch? |
| [One task across devices](platforms.md) | Which surface suits the space, input, interruptions and output? |
| [Inclusive interaction](inclusion.md) | How do different users perceive, operate and verify the same task? |
| [Trust and control](trust.md) | Who can see or change a photo, when and with whose permission? |
| [Rules](rules.md) | Which rule is meant? Every rule in one sentence, with a number to cite |
| [Screens](screens.md) | What is where on every screen, on a phone and on a desktop? |
| [Interactions](interactions.md) | What do a click, a tap, a drag and a key do, on a photo, a slider, a layer? |
| [Patterns](patterns.md) | How do elements work together: layout, dialogs, selection, undo, photos, AI, wording? |
| [Choosing a control](controls.md) | When should I use a button, menu, select or disclosure, and which edge belongs to it? |
| [Components](components.md) | Which element for which purpose, and how is it built? |
| [Foundations](foundations.md) | Which colour, text style, distance, shape, shadow, motion or icon? |
| [Finding missing content](recovery.md) | Why is a list empty, and what will bring the entries back? |
| [Reviewing](reviewing.md) | How is the interface checked, and how is a finding written? |
| [Review of 29 December 2026](review-2026-12-29.md) | Which journeys were checked, what changed and where are the limits of the checks? |
| [Findings](findings.md) | What went wrong before, what is still open, and what keeps it from coming back? |
| [Review report](review-report.md) | What did we check and which findings have we verified on the integrated revision? |
| [Sharing example](review-sharing.md) | How do we catch a jumping form, a misleading preset or an unexpected permission? |

## Citing a rule

Every rule has a number in [Rules](rules.md), such as BTN-1 or SAVE-3. Name it in a review, a pull request or a finding: "two filled buttons in the header of the trash, breaks BTN-1". Then nobody has to argue about taste, and the next person finds the reason. If something is wrong and no rule fits, the rule is missing: [add it](#when-you-find-something).

## Seeing it

To see every element with the real code, in both themes, start the development server and open <http://localhost:5173/design-system.html>. The page needs no API and no login, and is not part of a build.

```bash
pnpm --filter ./frontend dev
```

Under **Choose a control**, change the example preset with the keyboard or a pointer. Expand **Rules** beside any section to read its guidance and checks in place. Use **Find a design rule** to search the local rules by number, words or test name. A link like <http://localhost:5173/design-system.html?rule=MENU-5,LIST-3> opens just those results. The [command line](agents.md#look-up-rules) returns the same rows as JSON.

Try [six situations](recovery.md#try-both-sides-of-the-action) in the gallery. Follow each action through to the changed view (BUILD-6).

The gallery follows LAY-14 and SPACE-2. At 360 and 390 px and with [text at 200 %](reviewing.md#where-to-look), check that the examples fit their cards, the choices wrap before their labels overlap and the tabs have at least 44 px for a finger. With [Playwright installed](../../tools/ux-audit/README.md) and the server running, run `node tools/ux-audit/design-system.js` from the repository root.

## Where it comes from

Arciva’s [specifications](../../openspec/specs) define product behaviour. This system defines how to deliver it consistently in the browser, desktop app and phone app. We target [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) and use [ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/patterns/) for interaction examples. Passing the automated checks alone cannot establish accessibility. If a requirement creates a barrier, document the conflict, agree on the accessible behaviour and correct both the requirement and its implementation.

Apple’s [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) inform the design. The [comparison](apple-hig.md) links each relevant topic to an Arciva decision and a check. Our Stone Trail palette, quiet surfaces, system fonts, own icons, sentence case and visible alternatives to gestures carry across platforms. Adapt the presentation to the space and input available.

## Principles

1. **The photo comes first.** Controls are quiet, and leave when they are not needed. Around a photo, colours are neutral.
2. **One main action.** Each view has at most one filled button. Everything else is quieter.
3. **Phone and desktop are equal.** The same names and functions, arranged for thumb or mouse.
4. **Prefer undo.** Ask before an irreversible step. [Requests to the assistant](agents.md#decisions) have additional safeguards.
5. **The user decides.** Distinguish an AI suggestion, an instruction from the user and a change already made.
6. **Never by colour alone.** A state also has a shape, an icon, a word or a weight.
7. **Respond at once.** Show the effect immediately. Say “Saved” only when the change has arrived. [Sending and saving](patterns.md#sending-and-saving)
8. **The user always knows where they are.** The same frame on every page, and a way back.

## Building an element

1. Look in [Components](components.md). If there is a React component or a class, use it.
2. If it almost fits, extend it, so that all places get better.
3. Only if nothing fits, build something new, from [tokens](foundations.md) alone: no fixed colours, no own font sizes, no own radii.
4. Is it used in a second place? Move it to `frontend/src/components/`, and add it here and to `Gallery.tsx`.

### Checklist

- [ ] The starting point, affected photos, result and way back are clear, also from the names and states of the controls
- [ ] One frame per group. Focus and selection are still visible. Each menu entry has one target. Values and details follow the [control guide](controls.md)
- [ ] Uses tokens only, and works in the light and the dark theme
- [ ] Has all states: normal, hover, pressed, focus, chosen, disabled, busy, error, empty
- [ ] Can be used with the keyboard, and the focus is visible
- [ ] Shows its word all the time, unless its icon is one that everybody knows. Icons without text have an `aria-label` and a `title`
- [ ] Keeps its height and place when something in it is chosen, and moves nothing else
- [ ] Is at least 44 px high for fingers, 36 px in bars for a mouse
- [ ] Fits at 360, 390, 844×390 (phone on its side), 1024 and 1440 px
- [ ] A shared link shows the whole photo for a single image or the start of the series. A visitor can open a photo without scrolling (PHOTO-12)
- [ ] Still works with text at 200 % and with reduced motion
- [ ] Wording follows [the rules](patterns.md#wording)
- [ ] Was tried without a connection and with a slow one: nothing is lost, and the message helps
- [ ] Does not repeat one of the [findings](findings.md)

Use this checklist for each changed view in a [short review](reviewing.md#two-kinds). Check the transitions too, including a change at the bottom of a scrolled dialog and its reversal (REVIEW-4). Record what you tried, the rule numbers for any findings and any gaps.

## When you find something

Whoever notices that something looks or behaves differently than here, in a review, in use or in the code:

1. Enter it in the [findings](findings.md), also if it is repaired at once, with the number of the [rule](rules.md) it breaks.
2. If no rule would have prevented it, add one: a row with the next free number in [Rules](rules.md), and the explanation on the page it belongs to.
3. Repair it at the source: the component, class or base style that all places use.
4. Add a regression test that fails before the fix and passes afterwards. For a judgement that requires a person, add a repeatable visual check to the checklist.
5. Keep the finding open until someone independent verifies the original case and affected uses on the integrated revision. [Report coverage and acceptance separately](reviewing.md#two-decisions).

## Changing the design system

Values are in [index.css](../../frontend/src/index.css) (colours), [tokens.css](../../frontend/src/design-system/tokens.css) (everything else) and [components.css](../../frontend/src/design-system/components.css) (classes). Change them there, and in the same pull request these pages and the gallery.

A rule is changed in [Rules](rules.md) and on the page that explains it, in the same pull request. Its number stays. A rule that is given up moves to the end of the list with the reason, and its number is never used again: old reviews and findings still name it.

Keep the [task index](#start-with-a-task) small. Each row has a task, two links and a comma-separated list of active rule numbers. People can follow the links and agents can look up just those rows in Rules. Keep the rule text and its checks there. The first link needs a unique heading fragment. It is the task key for [the brief generator](development.md#generate-a-starting-brief). Preserve that key when renaming a task.

Tests guard it, in `frontend/src/design-system/__tests__/`. The most important ones: `rules.test.ts` counts what is [not allowed any more](findings.md#limits). `designSystem.test.ts` fails when a pair of colours in [colors.ts](../../frontend/src/design-system/colors.ts) is too pale in one of the themes, or when these pages name a token, class or component that does not exist. `ruleNumbers.test.ts` fails when a number is used twice, when a page or a finding names a rule that does not exist, when a link leads to a title that is gone, or when a finding has no rule.
