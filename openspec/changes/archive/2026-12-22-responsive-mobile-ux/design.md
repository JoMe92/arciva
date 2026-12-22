## Context

The app was walked through with Playwright on 2026-12-22 at 390x844, 360x640, 844x390, 820x1180 and 1440x900. Each step recorded a screenshot plus controls that were off-screen, covered, or smaller than 40 px.

| # | Finding | Principle violated | Severity |
| - | - | - | - |
| 1 | Filter dialog opens about 40 % outside the left screen edge; Reset, Close and rating chips cannot be tapped (390, 360) | Visibility, user control | Blocker |
| 2 | Quick Fix and Canvas have no entry point on phones | Feature parity | Blocker |
| 3 | At 844x390 and 820x1180 the desktop layout leaves about 55-110 px for the photo | Content first | Blocker |
| 4 | Header controls overlap each other up to and including 1440 px | Visibility | Blocker |
| 5 | Image Hub keeps a 288 px side pane on a 390 px screen, so photos are cut off | Responsive content | High |
| 6 | Image Hub is not linked from the phone start page | Discoverability | High |
| 7 | 53 controls under 40 px in the phone grid (rating buttons 16x22, reject 16x18), some outside their card | Fitts's law, 44 px target | High |
| 8 | Opening a photo needs a double click, which is undiscoverable on touch; there is no multi-select | Platform conventions | High |
| 9 | About 90 px between content and bottom bar stay empty | Content first | Medium |
| 10 | Project title is truncated to "T…" next to five header buttons | Hierarchy | Medium |
| 11 | Dialog close button wraps onto its own row and dialogs waste header space | Consistency, thumb reach | Medium |
| 12 | Filmstrip repeats rating, color and status for every photo, using 180 px | Signal to noise | Medium |
| 13 | Project cards show a placeholder although the project has photos | Recognition over recall | Medium |

## Goals / Non-Goals

**Goals:** every feature reachable by touch; no overlapping or off-screen controls from 360 px up; the photo is the largest element in every photo view.

**Non-Goals:** a visual rebrand, offline editing, translation of the UI, image pipeline speed (separate change).

## Decisions

- **Compact below 1024 px, or when the viewport is under 500 px high.** One hook, `useCompactLayout`, replaces the two diverging portrait checks. Portrait checks were the reason landscape phones got the desktop layout. The alternative, a third tablet layout, triples the test matrix for little gain.
- **Bottom navigation in portrait, side rail in short viewports.** At 390 px height a bottom bar would take a sixth of the screen.
- **Tap opens, select mode selects.** This matches phone galleries. Desktop keeps click to select and double click to open.
- **Edit is a workspace panel, not a sheet.** Photo on top (or left in landscape), controls below, so the effect of a slider is always visible.
- **`OverlayDialog` decides placement.** Bottom sheet on compact, clamped popover otherwise. Callers do not change.
- **Overflow menu for secondary actions.** Stacking, Canvas, theme, settings, shortcuts and logout move there on compact; desktop hides labels progressively and moves shortcuts and thumbnail size into the menu.
- **Side panels collapse automatically below 1360 px** unless the user has set them, so the photo keeps at least half the width.

## Risks / Trade-offs

- [Users who relied on tap-to-select on phones] → select mode is a visible button in the photo view.
- [Large `ProjectWorkspace.tsx`] → new parts go into their own components; no wider refactor here.

## Verification

The Playwright walkthrough is kept in `tools/ux-audit` and rerun afterwards. It fails on horizontal overflow, off-screen controls and unreachable features.
