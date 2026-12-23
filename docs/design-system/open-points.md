# Open points

The interface is older than this design system. When you change one of these places anyway, bring it up to date, and remove it here.

## Hard to read or to use

| Where | What | Instead |
| --- | --- | --- |
| Badges and the "pick" button with white on `--success` | Contrast 2.7 in both themes | `--success-text` on `--success-surface`, or dark text |
| Badge with `--text` on `--success` or `--warning` | Contrast below 2.5 in the dark theme | The matching surface and text tokens |
| `--focus-ring` in the light theme | Contrast 2.9 on white, 3 is needed | `--focus` |
| Outline of fields, and the track of the slider | Contrast 1.4 | Undecided: a darker line would change the look everywhere |
| Badges and labels with 10 px | Too small | `text-caption2` |
| Confirming in the trash and in `DeleteModal.tsx` | Deleting looks like the normal main action | `.btn--danger`; `ModalShell.tsx` needs a setting for it |
| Tabs in `InspectorPanel.tsx` | The arrow keys do not move between them, so the second tab is out of reach for the keyboard | Arrow keys, as in the [ARIA pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) |
| "Log out" in `AppNav.tsx` that fails | Uses `window.alert` | `NoticeBar.tsx` |

## Different without a reason

| What | How many | Instead |
| --- | --- | --- |
| Colours with a value after the comma, some with two different ones (`#E1D3B9` and `#EDE1C6` for `--border`) | Almost every file | `bg-surface`, `border-border` … |
| Buttons put together from single classes, with weights 400, 500 and 600 | More than 60 | `.btn` |
| Buttons with 12 or 4 px radius in the edit panel | `LooksTool.tsx`, `ProfileTool.tsx`, `QuickFixPanel.tsx` | `.btn` |
| Dark log in button with 16 px radius | `AuthGate.tsx` | `.btn--primary` |
| Fields with 8, 14 and 16 px radius | Several dialogs | `.field` |
| Tags | `Tag.tsx`, `ProjectFields.tsx` | `.chip` |
| Switches | `OverflowMenu.tsx`, `NetworkSettings.tsx` | `.switch` |
| `CountBadge` | Twice: `Badges.tsx` and `Common.tsx` | `.badge` |
| Segments | `Segmented` in `ImageHubBrowser.tsx`, and the views in `TopBar.tsx` | One component |
| Labels in capitals | `KeyDataGrid.tsx`, `ProjectIndex.tsx`, settings | `text-caption text-text-muted` |
| Levels as numbers (`z-[72]`) | About 20 | `z-(--layer-dialog)` |

## To decide

- The logo and the log in page say **Archiver**, everything else says **Arciva**.
- `frontend/moockup/` holds an old draft of buttons in 23 tones. Nothing uses it, and it contradicts this design system.
