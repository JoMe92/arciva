# Inclusive interaction

Can I tell which two photos are selected, move just those to the trash and get them back if I miss the notice? Repeat [the task](agents.md#check-the-target) with a screen reader, with keys alone and with large text. Apple's [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) and [VoiceOver](https://developer.apple.com/design/human-interface-guidelines/voiceover) guidance informs the checks below. The examples identify existing code. Each changed view still needs its own checks.

## Meaning beyond the picture

- **Identify the photo once.** [AssetTile](../../frontend/src/features/hub/components/AssetTile.tsx) names the button with the file, date and relevant states. [GridPicture](../../frontend/src/shared/components/GridPicture.tsx) can then use an empty `alt` for the duplicate image. A filename identifies a file. Where the subject matters, make an available description readable too. Respect what the viewer may see. Never guess identities or expose private metadata in an alternative.
- **Name the difference.** Show selection with a mark and expose the same value through `aria-pressed` in selection mode. Include the name of a colour label in its control. Check a selected tile next to a focused tile in greyscale. A read error must still be identifiable with the thumbnail missing.
- **Give the result behind a graphic.** [PhotoTonesPanel](../../frontend/src/features/workspace/components/PhotoTonesPanel.tsx) names the histogram and gives clipping values. [A white test image](../../frontend/src/features/workspace/__tests__/HistogramBar.test.tsx) yields “White 100%”. That answers how much is clipped. If an action depends on individual points of a curve, expose their positions and values as well.
- Pair sound or vibration with a visible, readable event. For instructional media supplied by Arciva, caption speech and meaningful sounds and describe essential visual steps in text or audio.

## Focus and announcements

Use [HTML semantics](patterns.md#keyboard-and-screen-readers). Start with one page heading, nest sections in reading order and give each group a name. Keep the focused control [in view](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) above sticky bars, notices and the on-screen keyboard. Check both Tab directions.

| Transition | Focus | What to hear |
| --- | --- | --- |
| Type a search | Keep the insertion point. When removing a filter follow [KEY-13](components.md#active-filters). | Announce the settled count or [empty result](../../frontend/src/components/NoResults.tsx) politely. Keep actions outside the status. |
| Submit invalid values | Preserve entries and go to the first invalid field. | Pass the [Field](../../frontend/src/components/Field.tsx) attributes through to the input. Check label, invalid state and correction. Avoid repeating its alert in a notice. |
| Open and close a dialog | Enter the dialog, then return to the opener or the next relevant control if it disappeared. | Hear the dialog name and initial control. Escape in a nested menu closes just the menu. |
| Finish work in the background | Leave the current task in place. | Announce the outcome once. Reserve alerts for failures that need attention. Avoid reading every progress tick. |

Use [useDialogFocus](../../frontend/src/shared/hooks/useDialogFocus.ts) and [trapTab](../../frontend/src/shared/trapTab.ts). Keep the [assistant](components.md#assistant) reachable beside an ordinary dialog. Preserve typing in chat when a response opens one. Check the exclusive scope of a destructive question separately (DLG-7, DLG-12).

## Ways to act

Apply Apple's [gestures](https://developer.apple.com/design/human-interface-guidelines/gestures) and [keyboards](https://developer.apple.com/design/human-interface-guidelines/keyboards) guidance to each command.

1. Provide a visible path with one pointer, without a long press, hover, pinch or [drag](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html). For example, [zoom and fit](../../openspec/specs/mobile-photo-workflow/spec.md#scenario-zoom-without-a-gesture) must work by tapping buttons. Measure each touch area at least 44 × 44 CSS px (SPACE-2). Tap adjacent edges to check for overlap.
2. Repeat with keys alone. Check [shortcut boundaries](../../openspec/specs/keyboard-shortcuts/spec.md#requirement-shortcuts-do-not-get-in-the-way). Delete in a slider must leave the photos in the project.
3. Use voice control to select a button by saying its visible words in each language (KEY-10). For repeated names, identify the object or group. Check switch scanning can reach and activate the same controls without timing a gesture.

## Text and contrast

Apple's [typography](https://developer.apple.com/design/human-interface-guidelines/typography) guidance ties text size to its role and the reader's preferences. Choose the [Arciva text style](foundations.md#text) by role and keep sizes relative. At [200% browser text size](reviewing.md#where-to-look), confirm wrapping, access to the last action and preservation of selection across layout changes. Test browser zoom and larger system text on devices separately. A web view may respond differently to system text settings. Make the full value of a shortened name available by touch and keyboard as well as on hover.

Measure the [rendered colours](foundations.md#colours) in both themes over light and dark photos. Use at least 4.5 to 1 for text and 3 to 1 for controls, marks and focus rings against adjacent colours (KEY-8). [Palette tests](../../frontend/src/design-system/__tests__/designSystem.test.ts) cannot measure a translucent overlay on a photo. With [forced colours](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/forced-colors), shadows can disappear. Keep a real border or outline for focus and a shape or text for selection. Let system colours apply.

## Motion and time

Use [motion](https://developer.apple.com/design/human-interface-guidelines/motion) to explain a change. Keep actions interruptible. With reduced motion, reach the same final state and focus without waiting for an animation event.

- Use the [duration tokens](../../frontend/src/design-system/tokens.css). When a group opens, call [showOpened](../../frontend/src/shared/showOpened.ts). It waits for the next frame. For an immediate scroll use its `scrollBehavior()` helper. It checks the current system preference each time. With reduced motion, Arciva reveals the migration plan, a panel section, an editing tool or the active thumbnail without a smooth scroll. Test a preference change with the [sidebar](../../frontend/src/features/workspace/__tests__/Sidebar.test.tsx) and [filmstrip](../../frontend/src/features/workspace/__tests__/filmstrip.test.tsx) still open.
- Keep a way back after a [notice](components.md#notice) expires. Test [focus and timeout](../../frontend/src/components/__tests__/NoticeBar.test.tsx), then restore from the trash without the notice. In a [slideshow](../../frontend/src/features/workspace/__tests__/Slideshow.test.tsx), check that Pause remains reachable when controls fade.

## Language and direction

Follow [Inclusion](https://developer.apple.com/design/human-interface-guidelines/inclusion) and [Writing](https://developer.apple.com/design/human-interface-guidelines/writing). Say which object changes and how to recover. Avoid assumptions about a person's family, gender, name order or technical knowledge.

Arciva supports [English and German](../../openspec/specs/interface-language/spec.md). Use [whole translated phrases and locale formatters](../frontend/languages.md) for visible and spoken text. Switch languages with a selection. Check the document language, count at zero, one and several, decimal separator, dates, labels and errors. Keep people's names and filenames intact.

Check the operating system’s language separately from the language chosen in the web interface (WORD-2). Supply complete Android string resources and iOS translations for lock prompts, download errors and permission reasons. Keep arguments such as progress counts intact. Test both languages before signing in. The lock must cover the entire page, including while its content scrolls. At large text sizes in landscape, reach Unlock without touching a control underneath (LAY-14).

Plan for [right-to-left text](https://developer.apple.com/design/human-interface-guidelines/right-to-left) even in an English interface. Isolate an unknown name with [`<bdi dir="auto">`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/bdi) and check an Arabic name next to a count and parentheses. Use logical spacing. In a future mirrored layout, reverse navigation cues while preserving the actual photograph, clockwise rotation and digit order. Test a fully mirrored layout separately before claiming support.

## Evidence by platform

| Environment | Try the affected task |
| --- | --- |
| Windows | With NVDA and keyboard, follow headings, names and changes. Repeat with a contrast theme. |
| Linux | With Orca, check reading order and focus after returning from a file picker. Record the browser or desktop build. |
| Android | With TalkBack, swipe through actions, activate one and return with Back. Check the keyboard leaves recovery reachable. |
| iPhone or iPad | In Safari use VoiceOver, larger text and reduced motion. Report the [iOS app](../mobile/ios.md) separately. |

For the [development handoff](agents.md#building-and-reviewing), assert role, localized name, state, focus and result in a regression test. Record the actual platform, assistive technology, settings and outcome of each manual check. Record untested combinations under [Gaps and observations](review-report.md#gaps-and-observations). A DOM assertion cannot verify spoken output or touch geometry.
