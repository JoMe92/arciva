# Design system

How the interface of Arciva looks and behaves. Read this before you build or change an element, and name its rules when you review one.

| Page | Answers |
| --- | --- |
| [Rules](rules.md) | Which rule is meant? Every rule in one sentence, with a number to cite |
| [Screens](screens.md) | What is where on every screen, on a phone and on a desktop? |
| [Interactions](interactions.md) | What do a click, a tap, a drag and a key do, on a photo, a slider, a layer? |
| [Patterns](patterns.md) | How do elements work together: layout, dialogs, selection, undo, photos, AI, wording? |
| [Components](components.md) | Which element for which purpose, and how is it built? |
| [Foundations](foundations.md) | Which colour, text style, distance, shape, shadow, motion or icon? |
| [Reviewing](reviewing.md) | How is the interface checked, and how is a finding written? |
| [Findings](findings.md) | What went wrong before, what is still open, and what keeps it from coming back? |

The first three say what Arciva wants to be like to use. The next three say how that is built. The last two keep it that way.

## Citing a rule

Every rule has a number in [Rules](rules.md), such as BTN-1 or SAVE-3. Name it in a review, a pull request or a finding: "two filled buttons in the header of the trash, breaks BTN-1". Then nobody has to argue about taste, and the next person finds the reason. If something is wrong and no rule fits, the rule is missing: [add it](#when-you-find-something).

## Seeing it

To see every element with the real code, in both themes, start the development server and open <http://localhost:5173/design-system.html>. The page needs no API and no login, and is not part of a build.

```bash
pnpm --filter ./frontend dev
```

## Where it comes from

1. **The interface of Arciva** gives the look: the warm colours called Stone Trail, pills, rounded cards, fine lines instead of shadows.
2. **The [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) of Apple** give the behaviour: hierarchy, text styles, sizes, roles of buttons, sheets, menus. They were compared in December 2026.
3. **WCAG 2.2 AA** and the [ARIA patterns](https://www.w3.org/WAI/ARIA/apg/patterns/) decide about contrast, keyboard and screen readers.

If they contradict each other, accessibility comes first, then the [specifications](../../openspec/specs), then this design system, then Apple.

Arciva is a web app on every system, not a copy of an Apple app. Therefore these are left out on purpose:

- **SF Pro and SF Symbols.** Their licences do not cover a website. Arciva uses the font of the device and [its own icons](foundations.md#icons).
- **Liquid Glass.** It is made for controls that float above moving content, and is expensive to draw on small devices. Bars in Arciva are opaque. Only controls on photos are translucent.
- **Title Case.** Arciva writes "Move to trash", not "Move to Trash".
- **Swipe to close as the only way.** Every gesture also has a button.

## Principles

1. **The photo comes first.** Controls are quiet, and leave when they are not needed. Around a photo, colours are neutral.
2. **One main action.** Each view has at most one filled button. Everything else is quieter.
3. **Phone and desktop are equal.** The same names and functions, arranged for thumb or mouse.
4. **Undo instead of asking.** Only what cannot be undone asks first.
5. **The user decides, the AI suggests.** Both can always be told apart.
6. **Never by colour alone.** A state also has a shape, an icon, a word or a weight.
7. **It is done when the user has done it.** What was pressed, written or sent is there at once. The app takes care that it arrives, and only speaks up when it does not. [How](patterns.md#sending-and-saving)
8. **The user always knows where they are.** The same frame on every page, and a way back.

## Building an element

1. Look in [Components](components.md). If there is a React component or a class, use it.
2. If it almost fits, extend it, so that all places get better.
3. Only if nothing fits, build something new, from [tokens](foundations.md) alone: no fixed colours, no own font sizes, no own radii.
4. Is it used in a second place? Move it to `frontend/src/components/`, and add it here and to `Gallery.tsx`.

### Checklist

- [ ] Uses tokens only, and works in the light and the dark theme
- [ ] Has all states: normal, hover, pressed, focus, chosen, disabled, busy, error, empty
- [ ] Can be used with the keyboard, and the focus is visible
- [ ] Shows its word all the time, unless its icon is one that everybody knows. Icons without text have an `aria-label` and a `title`
- [ ] Keeps its height and place when something in it is chosen, and moves nothing else
- [ ] Is at least 44 px high for fingers, 36 px in bars for a mouse
- [ ] Fits at 360, 390, 844×390 (phone on its side), 1024 and 1440 px
- [ ] Still works with text at 200 % and with reduced motion
- [ ] Wording follows [the rules](patterns.md#wording)
- [ ] Was tried without a connection and with a slow one: nothing is lost, and the message helps
- [ ] Does not repeat one of the [findings](findings.md)

Every line stands for rules with a number. A [short review](reviewing.md#two-kinds) of a pull request goes through this list, and names the number where something does not fit.

## When you find something

Whoever notices that something looks or behaves differently than here, in a review, in use or in the code:

1. Enter it in the [findings](findings.md), also if it is repaired at once, with the number of the [rule](rules.md) it breaks.
2. If no rule would have prevented it, add one: a row with the next free number in [Rules](rules.md), and the explanation on the page it belongs to.
3. Repair it at the source: the component, class or base style that all places use.
4. Add a guard: a test that fails when it comes back. If a computer cannot see it, add a line to the checklist above.

## Changing the design system

Values are in [index.css](../../frontend/src/index.css) (colours), [tokens.css](../../frontend/src/design-system/tokens.css) (everything else) and [components.css](../../frontend/src/design-system/components.css) (classes). Change them there, and in the same pull request these pages and the gallery.

A rule is changed in [Rules](rules.md) and on the page that explains it, in the same pull request. Its number stays. A rule that is given up moves to the end of the list with the reason, and its number is never used again: old reviews and findings still name it.

Tests guard it, in `frontend/src/design-system/__tests__/`. The most important ones: `rules.test.ts` counts what is [not allowed any more](findings.md#limits). `designSystem.test.ts` fails when a pair of colours in [colors.ts](../../frontend/src/design-system/colors.ts) is too pale in one of the themes, or when these pages name a token, class or component that does not exist. `ruleNumbers.test.ts` fails when a number is used twice, when a page or a finding names a rule that does not exist, when a link leads to a title that is gone, or when a finding has no rule.
