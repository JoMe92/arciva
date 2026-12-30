# One task across devices

Choose the result and the way back first. A platform may change the arrangement, native chooser or available action. Describe any difference that affects the result **before** the person starts. This is how we apply the [Apple comparison](apple-hig.md) to the web UI, the phone apps and the Windows and Linux desktop app.

## Space and input

Use [useCompactLayout](../../frontend/src/shared/hooks/useCompactLayout.ts) for the page decision. Below 64 rem of width or 500 CSS px of height use the compact frame. Height below 500 px also selects the short arrangement. A 1440 px wide browser with a 32 px root has 45 rem. It must adapt even if no resize event has fired. Inside that frame, use the actual space left by chat, splitters and panels. Follow [layout](patterns.md#layout) and the [adaptive contract](../../openspec/specs/adaptive-layout/spec.md).

| Situation | Build | Verify |
| --- | --- | --- |
| Phone in portrait | Keep subject, title, back path and primary command available. Let secondary actions move to More. Apply safe insets once. | At 360 × 640 and 390 × 844 enter long German text, summon the software keyboard and reach the error and submit action. |
| Short display | Use the side rail. Keep the primary action in the sheet header if the keyboard or height would bury it. Scroll the contents. | Rotate during a selection and during correction of a field. Check the same items, draft and focus after returning. |
| Tablet, touch laptop or resizable desktop | Choose touch targets by capability. Preserve keyboard and pointer paths at compact widths. Avoid hover-only disclosure. | Touch one target, use Tab on the next, then resize across 1024 px while a menu is open. Check its anchor or a controlled close. |
| Windows and Linux desktop | Use the platform font, visible focus, native file selection and the [project shortcuts](interactions.md#keys). Reserve browser and OS chords. Give right-click an equivalent visible action. | At 1024 and 1440 px use keyboard only, mouse and trackpad. Try a narrow pane beside chat, OS scaling and a second window. Record OS, host, scale and font. |
| Installed phone app and mobile web | Discover native capabilities before offering a device-specific action. Fall back to the supported web workflow when available. | Refuse a permission, leave for a system chooser and cancel, then return. Check [access and denial](trust.md#access-to-photos). Verify Android Back separately from a browser Back action. |
| Guest opening a shared link | Keep the guest’s gallery and actions separate from owner navigation and chat. | Load the URL directly in a fresh session. Test denied access and a withdrawn share without revealing the owner’s library. |

**Input changes mid-task.** A pointer can move independently of focus. Hover can preview an action, never start a write. Mark the current target while dragging, distinguish copying from moving and give a visible non-drag path. When capture is cancelled or the window loses focus, clear transient hover and drag feedback. Commit only the intended change. Keep native text selection and editing keys inside text inputs. For pen input, make the same direct actions possible without relying on pressure or a second button. Follow [photo-specific interactions](interactions.md) and [alternatives](inclusion.md#ways-to-act).

**Do not simulate a different platform.** On a desktop, use the shortcuts and file capabilities the host actually supports. Keep native controls for authentication, permission requests, file selection and system sharing. Do not copy iOS prompts into a browser. If a capability is unavailable, explain the constraint where it matters and offer the nearest safe next action.

## Choose a surface

Choose the least disruptive surface that preserves the context. Give the same task one owner even if the presentation changes.

| Question | Preferred pattern | On exit |
| --- | --- | --- |
| Is the person moving to a destination they may revisit? | Link, title, current navigation and a direct URL where the route supports it | Back returns to the source with its previous place. |
| Is it a persistent part of the same workspace? | Panel, tabs or disclosure. Keep the photo in view. | Remember the open subject. Focus a visible trigger if the panel containing focus closes. |
| Is it a small set of commands for an identified subject? | Named menu. Use the same command model for overflow, right-click and keyboard. | Escape restores the opener. Selecting a command transfers focus to its result when appropriate. |
| Is it a brief contextual choice such as filtering? | [Popover](components.md#popover) on a wide screen and a sheet when compact | Retain applied filters. Restore the button’s expanded state and focus. Recalculate placement if the window changes. |
| Does progress depend on an answer or on a coherent group of fields? | [Dialog](components.md#dialog) with title, clear consequence, explicit exit and one primary decision | Keep a failed form open. On success, show the result and restore a surviving focus target. |
| Is precise work on a photo or draft the task itself? | [Full view](screens.md#views-that-fill-the-window) with a persistent escape route | Return to the item just viewed. Distinguish leaving the view from undoing an edit. |
| Did something happen without requiring a decision? | Inline status or [notice](components.md#notice). Persistent, actionable message for a failure | Preserve the task. Do not transfer focus for ordinary progress. |

**Lifecycle of a dialog.** Identify its opener, the initial focus and the target to restore if the opener disappears. Put the title and the action in reach even with the software keyboard visible. Keep Tab inside the active context, including the permitted assistant beside the dialog. Let Escape and Android Back dismiss the innermost step. While the dialog must await a result, keep its close paths consistent and retain a specific stop action if the job is cancellable. Recheck [overlay presentation](../../openspec/specs/overlay-presentation/spec.md) before introducing a second layer.

## Interruptions and return

Write the transitions before choosing the indicator. Record which state belongs to this view, this device, the signed-in account or a server job (BUILD-8). Keep stable identifiers across layout changes. Treat the item’s position as a display detail.

| Boundary | Invariant | Challenge |
| --- | --- | --- |
| Deep link or restart | Resolve the destination and current account before exposing private data. A bad URL or unavailable server needs a useful way onward. | Reload an inner route. Change accounts. Verify the old account’s selection and thumbnails never become the new account’s starting state. |
| Resize, rotation, chat or full-screen exit | Preserve the [visible anchor and last open photo](../../openspec/specs/photo-grid/spec.md#requirement-return-to-the-last-photo), zoom subject and active selection as appropriate. | Open a later photo, rotate, return to the grid and verify its ID. Do not scroll if it is already fully visible. |
| Slow response or a source switch | A delayed response belongs to its original target. The current view must not acquire its old count, error or preview. | Start request A, change the target, finish B, then A. Repeat with A failing. |
| Offline or app backgrounded | Distinguish a local preview, a durable queued edit, a server acknowledgement and an unknown outcome. Reconcile against current state on return. | Edit, disconnect and reopen. Check what is actually queued and the later acknowledgement using [saving rules](patterns.md#sending-and-saving). |
| Closing a window | Use the [desktop close contract](../../openspec/specs/app-delivery/spec.md#requirement-closing-a-desktop-window). Warn once when closing would lose work. | Open two windows, cancel closing the one with pending work, and verify both still show their own task. |
| Background job or system handoff | Dismiss, stop, cancel and retry have distinct effects. Do not infer completion from a closed panel or a returned share sheet. | Cancel an export, interrupt a separate export and restart. Check server state, the files and the wording against [export requirements](../../openspec/specs/photo-export/spec.md#requirement-cancelled-exports-stop). |

## Media and output

A good preview lets someone predict what they will get. Label any deliberate difference between a thumbnail, a working preview, the original and the delivered result. Check the output itself as well as the UI that requested it (BUILD-8).

| Work | What the interface must communicate | Acceptance example |
| --- | --- | --- |
| Photo, scan or comparison | Show orientation, crop, active version, selected profile and zoom at the step where they matter. Keep a neutral [photo surround](foundations.md#on-photos). | Inspect a bright and dark photo, a rotated portrait and a negative. Compare the same area before and after. Verify the delivered edit without overwriting the original. |
| Map, histogram or progress chart | State scope, units, missing data and the meaning of marks. Pair selection with an accessible name and a way to inspect the underlying data. | Suppress the map background or a channel colour. Keep the selected photos identifiable and explain absent coordinates or unavailable details. |
| Film, audio or slideshow | Keep playback separate from navigation. Preserve aspect ratio. Give pause, resume, time or position and an exit where applicable. Use visual equivalents for sound and haptics. | Interrupt playback, rotate and return. Verify the current item, user-initiated sound and restored controls. Check captions or an equivalent for meaningful speech when present. |
| PDF, print or book | Show paper size, orientation, margins, crop policy and page count. Name what a sample preview represents. | In [PrintDialog](../../frontend/src/features/workspace/PrintDialog.tsx) compare the first page with the PDF. Check the last partial page, captions, landscape photos and destinations. Generating a PDF does not confirm printing. |
| Export, download or sharing | Distinguish file creation, device save and access given to other people. Show count, format, size or quality limits and location metadata choice. | Compare a server export and a [phone export](../user-guide/exporting.md#when-the-phone-exports). Inspect one delivered file. Cancel sharing, retry a failed save and verify that the files and the recipient match the intended action. |

For a component change, run the focused tests such as [grid restoration](../../frontend/src/shared/__tests__/gridPlace.test.tsx) or [print preview](../../frontend/src/features/workspace/__tests__/PrintDialog.test.tsx). For a platform claim, record the [device evidence](inclusion.md#evidence-by-platform) and the output inspected. A DOM snapshot cannot establish colour fidelity, native sharing or print quality.
