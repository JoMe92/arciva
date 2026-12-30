# Foundations

The values everything is built from. Every rule here has a number in [Rules](rules.md).

Every value has a name, a *token*. Most work as Tailwind classes: `--surface` is `bg-surface`, `--text-muted` is `text-text-muted`, `--border` is `border-border`. All others are used with `var()`.

Use `bg-surface` for a surface and `var(--surface)` in a style or SVG. Both themes define the colour. A fallback such as `var(--surface,#FFFFFF)` hides a missing token and can put a light colour on a dark screen (COL-2).

## Colours

Choose by meaning, never by look. The dark theme then works on its own.

| Token | For |
| --- | --- |
| `--text` | Text and icons |
| `--text-muted` | Secondary text, help, icons that are not chosen |
| `--surface` | Bars, cards, panels, dialogs, fields |
| `--surface-subtle` | The page behind them, footers of dialogs |
| `--surface-muted` | Chosen segment, bar behind tabs, badges, own messages in the chat |
| `--surface-hover` | Rows and quiet buttons under the pointer |
| `--border` | Dividers and decorative outlines |
| `--border-strong` | Marks that need more weight, such as stars that are not set |
| `--field-border` | Outline of a field, including a slider value while typing |
| `--slider-track` | Unfilled part of a slider |
| `--slider-fill` | Filled part and thumb of a slider |
| `--primary` | The main action, what is chosen, progress |
| `--primary-strong` | The main action under the pointer or pressed |
| `--primary-contrast` | Text on `--primary` |
| `--danger` | Text and icons for deleting and errors |
| `--danger-fill` | Filled button for what cannot be undone, with white text |
| `--danger-surface`, `--danger-border` | Error message |
| `--warning-surface`, `--warning-border`, `--warning-text` | Warning |
| `--success-surface`, `--success-border`, `--success-text` | Success |
| `--ai` | [Everything the AI suggests](patterns.md#suggestions-of-the-ai), nothing else |
| `--focus` | Focus ring |
| `--photo-ground`, `--photo-fullscreen`, `--photo-backdrop`, `--on-photo`, `--photo-control` | [On photos](#on-photos) |
| `--photo-place` | Where a photo is about to appear |
| `--backdrop` | Behind dialogs |

**Not in new code:** `--sand-100`, `--river-500` and the other tokens named after a colour, and `--focus-ring`, which is too pale in the light theme. `--stone-trail-mark-surface`, `--placeholder-bg-beige` and their relatives belong to the logo and to the pictures of empty projects.

Text needs a contrast of 4.5 to 1. Icons, marks, field outlines, slider tracks and the focus ring need 3 to 1 against their surroundings. Check both parts of the track against the panel and against each other. Include the actual background in both themes, such as `--surface-muted` behind the HSL sliders.

All approved pairs are in [colors.ts](../../frontend/src/design-system/colors.ts), and a test measures them. Add a pair there before you use a new one. `--success` and `--warning` are for shapes, not for text. What stands on them is `--on-state`, in both themes.

**The colour labels** (red, yellow, green, blue, purple) are data of the user. Do not use them for the interface.

## Text

The font is that of the device. One style is size, line height and weight together.

| Class | Size / line | Weight | For | Related Apple role |
| --- | --- | --- | --- | --- |
| `text-title` | 24 / 30 | 600 | Title of a page on a desktop | Title 2 |
| `text-title2` | 18 / 24 | 600 | Title of a page on a phone, section of a page | Title 3 |
| `text-headline` | 16 / 20 | 600 | Title of a dialog or an empty page | Headline |
| `text-subhead` | 15 / 20 | 600 | Section in a dialog | Subheadline |
| `text-body` | 14 / 20 | 400 | Text, buttons, fields, menus | Body |
| `text-footnote` | 13 / 18 | 400 | Help text, labels of fields, controls in bars | Footnote |
| `text-caption` | 12 / 16 | 400 | Second line of a tile, sliders | Caption 1 |
| `text-caption2` | 11 / 14 | 600 | Navigation at the bottom, badges | Caption 2 |

Compare typographic roles across systems. Apple point sizes do not prescribe CSS pixels. Arciva’s `text-body` uses 0.875rem, giving 14 CSS px at a 16 px root and 28 at 32 px. Keep browser zoom and larger default text usable. Check [text and contrast](inclusion.md#text-and-contrast) on the actual background.

- Only these eight sizes. Nothing is smaller than 11 px.
- Two weights are enough: 400 for reading, 600 for titles and actions. 500 is for labels of fields and chips.
- No capitals for emphasis, no italics, no other fonts. `font-mono` is only for commands, addresses and keys.
- Numbers that change use `tabular-nums`, so that nothing jumps.
- Let names wrap where possible. If `truncate` is necessary, keep the distinguishing part visible and expose the full name in the accessible name and a details view reachable before a decision. A hover `title` alone excludes touch and keyboard users. Messages and buttons are never cut.
- On touch screens the text in fields is 16 px, or iOS zooms in. `index.css` does this.

## What browsers draw

`progress`, checkboxes, radio buttons, sliders, the cross in a search field and the arrow of `summary` look different in every browser. `components.css` gives them the colours of both themes without a class. Something else that the browser draws, for example `meter`, gets its look there first.

## Distances

Multiples of 4 px: 4, 8, 12, 16, 24, 32. Use 2 and 6 px only inside a control.

| Distance | Between |
| --- | --- |
| 8 px (`gap-2`) | Icon and text, buttons in a group |
| 12 px (`gap-3`) | Tiles on a desktop, elements that belong together |
| 16 px (`space-y-4`) | Fields of a form, edge of a card |
| 24 px (`space-y-6`) | Sections |
| 4 px (`gap-1`) | Photos in a grid on a phone |

The edge of a page is 12 px on a phone (`px-3`) and 24 px on a desktop (`lg:px-6`).

| Token | Class | Size | For |
| --- | --- | --- | --- |
| `--spacing-control` | `h-control` | 44 px | Everything for a finger, and all buttons in dialogs |
| `--spacing-control-compact` | `h-control-compact` | 36 px | Bars and panels for a mouse |
| `--spacing-rating` | `size-rating` | 44 px | Each star, pick, reject and colour label below a photo, also with large text |
| `--spacing-bar` | `h-bar` | 56 px | Header on a phone |
| `--spacing-bar-wide` | `h-bar-wide` | 64 px | Header on a desktop |

A control may look smaller than 44 px if its touch area is large enough, for example the whole row around a switch.

Each star needs its own 44 × 44 px, even with an AI suggestion or four photos side by side (SPACE-2). On a narrow phone, put the suggestion above the controls. In a narrow comparison, wrap the stars and put pick and reject beside them. Keep both rows below the photo (SCREEN-5).

## Shapes

| Token | Class | Radius | For |
| --- | --- | --- | --- |
| – | `rounded-full` | pill | Buttons, chips, badges, search, switches |
| `--radius-dialog` | `rounded-dialog` | 24 px | Dialogs and sheets |
| `--radius-card` | `rounded-card` | 16 px | Cards, menus, fields, messages |
| `--radius-item` | `rounded-item` | 12 px | Items inside a card, menu or bar |
| `--radius-tile` | `rounded-tile` | 8 px | Photos in a grid, small pictures |

`rounded-card` is the only name of its radius. Tailwind's `rounded-2xl` looks the same today, but does not follow the token.

What is inside has a smaller radius than what is around it. Open photos have square corners: rounding would hide a part of them.

## Levels

A line separates what lies on the page. Only what floats above it has a shadow.

| Token | For |
| --- | --- |
| `--shadow-raised` | Small controls that float above a list |
| `--shadow-popover` | Menus, popovers, notices |
| `--shadow-dialog` | Dialogs, the assistant |

What lies above what, from low to high. Write `z-(--layer-dialog)`, never a number.

| Token | For |
| --- | --- |
| `--layer-raised` | Marks and controls on photos |
| `--layer-bar` | Header and navigation |
| `--layer-status` | Progress of the import |
| `--layer-assistant` | The assistant |
| `--layer-popover` | Popovers, small dialogs, photo viewer |
| `--layer-dialog` | Dialogs |
| `--layer-drop` | Area to drop files |
| `--layer-notice` | Notices with undo |
| `--layer-menu` | Menus |
| `--layer-pointer` | What the assistant points at |

Keep the levels of a map inside `.photo-map` with `isolation: isolate`. An error in the same container uses `z-(--layer-raised)` to appear above its controls. The map and its error stay below the menus and dialogs of the page (SHAPE-3).

## Motion

Motion shows where something comes from or that something works. It is never decoration.

| Token | Time | For |
| --- | --- | --- |
| `--duration-fast` | 120 ms | Hover, press, switch |
| `--duration-medium` | 180 ms | Sheet, menu, section that opens |
| `--duration-slow` | 300 ms | Progress |

Write `duration-(--duration-fast)`, with `--ease-standard` (`ease-standard`) for what moves. With reduced motion these times are 0. Animations with other times need their own `prefers-reduced-motion` rule. While a finger drags, the element follows it without delay. For a scripted reveal, use [showOpened or scrollBehavior](../../frontend/src/shared/showOpened.ts) at the time of the jump. CSS durations cannot change JavaScript scroll options. Check [motion and time](inclusion.md#motion-and-time) again after changing the preference without reloading.

## Icons

Icons are drawn in the code, as lines in the colour of the text: 24×24, line 1.6, round ends. Filled icons are only for a state, such as a star that is set.

- Search in `frontend/src/features/workspace/components/icons.tsx` and `frontend/src/shared/icons/` first. New icons belong in `shared/icons/`.
- Use SVG even for signs that look like a single character (ICON-1). A device font can lack the star. On photo thumbnails, use the filled `StarIcon` from `shared/icons/FeedbackIcons.tsx`. Keep the SVG hidden from screen readers (ICON-4) and include the meaning in the photo button's name, such as “4 stars” in the library grid or “Suggested” in the strip of similar photos.
- 20 px (`h-5 w-5`) in round buttons and navigation, 16 px (`h-4 w-4`) beside text.
- One icon has one meaning everywhere. The focus frame of `AiMark.tsx` only marks the AI: the assistant and everything it suggests. It has a line of 2.4 and a filled dot, because it is shown from 10 px. Do not use a star or a sparkle for the AI.
- An icon alone is enough for what everybody knows: back, close, more, turn, zoom. Everything else shows its word all the time, beside the icon or below it. A `title` is an addition and never the word: it only appears for a mouse that waits. Where there is no room, the less frequent tools go under "More" with their words, and the words do not go. A header may drop the words where the name of the page would be cut otherwise (LAY-11), as may its round buttons on a phone (LAY-12) and the button for filters (BTN-10).
- In a project, show "Copy" and "Paste" above the tools, and "Pick" and "Reject" beside the stars, also in a comparison (BTN-8). Judge each pair by the room left in its own row, including when a panel is resized. Where both words cannot fit, keep the two sheets and the clipboard, or the tick and the cross, in the same order. Keep the full names, titles, shortcuts and reasons why a button is disabled. Never shrink the stars or add a line for these words. The photo menu has room for both words in a row of their own.
- Beside a text, an icon is `aria-hidden`. Alone, its button has an `aria-label` and the same `title`.

## On photos

Choose the ground by what the person is doing (PHOTO-1, PHOTO-9). A viewer can fill the window and still be a workspace.

- **Working with photos.** Put `bg-photo-ground` on the area that holds the picture, including the space at its sides. The same `--photo-ground` surrounds a photo in a project, in the library and in each pane of a comparison. It is a gray without colour, because a warm surface makes a photo look colder. It follows the theme until the user chooses light, medium or dark in the settings.
- **Showing photos.** “Only the photo” and the slideshow use `--photo-fullscreen` (black) in both themes. Showing the playback controls keeps that ground. Leaving “Only the photo” brings back the chosen gray.
- **Controls.** Viewer bars with white text have their own dark `--photo-backdrop`. On the picture or its margins, put white `--on-photo` text and icons on `--photo-control` (black at 60 %), including messages while a preview loads. This keeps them readable even on white (PHOTO-4, KEY-8). In a comparison, dim only the rejected picture. Its ground, messages and rating controls stay at full contrast.
