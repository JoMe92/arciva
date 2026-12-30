# Interactive review on desktop and a physical Android phone, 30 December 2026

This is the follow-up to the [application review](review-2026-12-30.md) started on `fix/ux-review-20261229`. PR #677 merged while this review was running. The work continues on `fix/device-review-20261230`, integrated with `cdccbed0b` without changing the tested code. The question was whether a person can choose the right photos, predict the result, get out safely and recover when interrupted. [Review procedure](reviewing.md) and [report template](review-report.md) apply throughout.

## Decisions

| Decision | Result | Evidence |
| --- | --- | --- |
| Scope | Whole application, sampled paths | 23 route entries, 27 destinations and conditional surfaces. Inventory below. |
| Coverage | **Partial** | Each of the 45 web tasks has now been exercised on desktop and Android Chrome across the builds. The native app and additional environments have gaps. This is not a site-by-site sign-off. |
| Fixes | **Partly verified, acceptance open** | 14 new issues and six pre-existing sharing findings have implementations. Older cases and human review remain open. |
| Main risk | The photo in the preview could differ from the only mark, or visitors could receive unintended options | X1, T05, T06. Tested again on the running builds. No publication to an external host. |

### Coverage

The roster was frozen with 149 entries marked **Untested** before exercising them. The table keeps the first result of each planned pair. D and A refer to the first build, AL and the enlarged profiles to B, N and O to the two packages, and W to W1. Later attempts are recorded separately. An unfinished path gets no credit even where it exposed a defect. “Untested” includes a missing return step.

| Profile | Planned | Passed | Finding | Blocked | Untested | Stale | Inapplicable |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D | 45 | 40 | 0 | 1 | 4 | 0 | 0 |
| A | 45 | 36 | 2 | 1 | 6 | 0 | 0 |
| AL | 5 | 3 | 2 | 0 | 0 | 0 | 0 |
| A2 | 1 | 0 | 1 | 0 | 0 | 0 | 0 |
| D2 | 1 | 1 | 0 | 0 | 0 | 0 | 0 |
| N | 9 | 5 | 1 | 3 | 0 | 0 | 0 |
| O | 1 | 0 | 0 | 0 | 0 | 1 | 0 |
| W | 42 | 6 | 10 | 1 | 25 | 0 | 0 |
| Total | 149 | 91 | 16 | 6 | 35 | 1 | 0 |

**107/149 checked (71.8%)** for the opening roster. The 42 W rows are expanded in the [gallery log](review-device-sharing.md#coverage-by-case-and-independent-run). Repeated runs reuse IDs. The percentages describe the plan only. No percentages from different builds are added together.

| Additional run | Planned | Passed | Finding | Blocked | Untested | Stale | Inapplicable |
| --- | --- | --- | --- | --- | --- | --- | --- |
| B, missing web steps | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| C, missing web steps | 8 | 7 | 1 | 0 | 0 | 0 | 0 |
| W2 | 42 | 37 | 4 | 1 | 0 | 0 | 0 |
| W3 | 42 | 30 | 0 | 0 | 12 | 0 | 0 |
| V1 and V2 on W3 | 2 | 0 | 2 | 0 | 0 | 0 | 0 |
| W4 and V4, targeted | 11 | 11 | 0 | 0 | 0 | 0 | 0 |

B and C completed the 12 missing web steps below. W2 checked 41/42 and W3 checked 30/42, including the previously blocked second account. The separate [visitor layout regression](review-device-sharing.md#supplemental-visitor-checks-on-w3) has 30 automated observations. X1–X3 are exploratory findings and rechecks outside the original roster.

| Distinct confirmed findings in this follow-up | High | Medium | Low | Accepted after independent final review | Outstanding |
| --- | --- | --- | --- | --- | --- |
| 20 | 7 | 11 | 2 | 0 | 20 |

The original [36 findings](review-2026-12-30.md) and [six visitor findings](findings.md#shared-gallery-for-visitors) retain their own histories. These three groups give 62 distinct IDs to track across the wider review. The 20 above count D293–D298 once and add D364–D377. The eleven gallery findings also appear in the gallery log. Repairs, reruns and reopened cases never create a second ID. D372 concerns the bridge failure when saving edits, distinct from D362's native string resources.

## Inventory and method

- **Builds.** Version 0.56.0. Started on `7608b04cc` with the new REVIEW-1 to REVIEW-10 criteria. The initial local frontend came from `31c96bb0a` with equivalent production code. W2 used the interim working tree recorded in the gallery log. Review B used `22be61e56`, including the updated visitor rules from `320466c2b`. C used the 10:11 build `index-BySbUMfY`, changes committed as `7446d48b4`. The map translation change followed C in `6c38ac632`.
- **Isolation.** Separate local databases and media directories with a synthetic owner, three project cards, one 54-photo project, 58 items in Library, known and unknown faces, a film profile, four draft types and private galleries. Separate member and visitor sessions. Fresh fixtures for corrected login and four invented locations. Local HTTP over loopback and USB. No real accounts, user photos, hosted delivery, third-party assistant or charges. Only temporary fixtures were mutated.
- **Reviewers.** The lead coding agent chose actions step by step from rendered screens and checked screenshots, accessibility trees, focus, layout coordinates and return state. A separate agent compared the route list with the running product and performed the owner and visitor walkthrough. Grouped implementation work had separate agents for delivery and photo targeting. These are agent-operated sessions. There was no independent human participant. Browser input was dispatched by tools. Keyboard actions, direct routes, synthetic delays, measurement scripts and the controlled permission matrix are distinguished from physical-device observations.
- **Inventory.** `node tools/ux-audit/inventory.js` found 1,944 sites in 336 files before interaction, 1,946 on B and 1,948 on C. The last inventory has 23 route entries, 261 surfaces, 1,600 controls, 34 listeners and 30 key handlers. These are source occurrences. The independent pass added visitor roles, app gates, native intents and settings paths to the route list. The [route table](review-2026-12-30.md#user-journeys) and the entries below map tasks to specifications. A control may appear on several paths. No one-to-one mapping for all 1,948 sites is claimed.

| Profile | Platform and input | Environment |
| --- | --- | --- |
| D, D2 | Linux, Chromium in T3 Preview, 1440 × 900. Pointer, Tab, arrows, Escape and shortcuts | English, light, 16 px. D2 simulated 32 px root text. Assistant closed except setup. |
| A, AL, A2 | Physical Redmi A3, Android 15, Chrome 159. 720 × 1650 display, density 2. Chrome touch events via USB, Android swipes, Back, keyboard and device rotation | German light. 360 × 687 portrait, 743 × 280 landscape with browser and navigation visible. Keyboard reduced the visual height to 368–432 px during the recheck. A2 simulated 32 px default font through Chrome. |
| N | Same phone, Arciva Local 0.56.0 (56000), system keyboard, permission dialog, Android input, Home, Back and rotation | English light to German dark, normal text, local storage with no network. Separate [CI package](https://github.com/JoMe92/arciva/actions/runs/52708124345/artifacts/18223476110) from `cebf7a418`. Production frontend and mobile sources identical to the opening revision. All 134 web and native asset files matched its debug package. |
| O | Previously installed Arciva 0.55.0 | Read-only historical reference. No update, permission change or import into it. |
| W1–W4 and visitors | [Delivery log](review-device-sharing.md) | Desktop 1440 × 900, additional narrow desktop visitor view 360 × 640. Independent sessions, normal motion, no chat. |

## Task log

Each task starts with the synthetic owner unless signed out, scoped to a single destination unless entry is part of the task. Expected changes and return are in the action column. Leave photos, permissions and projects unchanged unless the task explicitly saves. Direct links were used for secondary pages and existing drafts. D and A are **first results**. The observation column also identifies later evidence. Local evidence uses the case number with d or a and a step suffix, or the rerun labels shown below. The repo carries redacted observations instead of raw sessions.

| ID and entry | Action, expected outcome and return | Rules and specification | D | A | Observation |
| --- | --- | --- | --- | --- | --- |
| E01 · login | From signed out, submit empty or wrong details. Correct the rejected entry, reach Projects, keep other accounts signed out. | FORM-15, KEY-1 · [accounts](../../openspec/specs/accounts/spec.md) | Untested | Untested | Rejection exposed an unhelpful 422 response on both (D365). Empty submit focused email. In C both rejected the reserved suffix inline, selected the address and reached three projects after correction in the same form (dx01end, ax01ok). |
| E02 · projects | Identify the library, user and project count. Open, dismiss and reopen the project menu without changing it. | SCREEN-2, KEY-12 · [project-details](../../openspec/specs/project-details/spec.md) | Passed | Passed | Three cards. Opened and dismissed project actions by Escape or outside touch, then reopened. The user and Library remained reachable. |
| E03 · projects | Type an unmatched project search. Clear and recover the same cards. | FB-16, KEY-1 · [project-details](../../openspec/specs/project-details/spec.md) | Passed | Finding | An unmatched query left zero of three projects. Clearing restored all cards. The German counter used the wrong case (D368). |
| E04 · projects | Open New project. Fill a title and cancel. Check the original list. | DLG-6, KEY-1 · [project-details](../../openspec/specs/project-details/spec.md) | Passed | Passed | Typed a disposable project title. Escape on desktop, keyboard Back then Cancel on Android. Three projects remained. The keyboard temporarily covered the phone footer. |
| E05 · archive | Visit Archive, identify scope and return to Projects without moving work. | NAV-6 · [project-archive](../../openspec/specs/project-archive/spec.md) | Passed | Passed | Archive was empty. Returned to Projects with no transfer. |
| E06 · library | Open the library and switch sources through Projects, Dates and Folders. Return to All. Check selected state and tap size. | SPACE-2, KEY-12 · [photo-library](../../openspec/specs/photo-library/spec.md) | Passed | Passed | Switched Projects, Dates and Folders, including the 57/1 date split, Imports and Later. All restored 58. Android targets at least 44 high. |
| E07 · library | Select two photos, check count and available destinations, then cancel selection. | SEL-9, KEY-1 · [photo-library](../../openspec/specs/photo-library/spec.md) | Passed | Passed | Marked photos 53 and 54. Count 1 to 2 with destinations present. Ending selection cleared the marks. |
| E08 · library | Open a photo, move one frame and back, enlarge and pan, fit and close. Check restored context. | INPUT-4, KEY-1 · [mobile-photo-workflow](../../openspec/specs/mobile-photo-workflow/spec.md) | Passed | Passed | 53 to 54 and back. Desktop arrows, enlarged, moved down via Move the view, fit and closed. Actual Android swipes, zoom and pan kept 53, then fit and return. A tap hid controls, a second restored them. |
| E09 · hub | Follow an old bookmark. Confirm that Library opens and offers a way back. | NAV-6 · [photo-library](../../openspec/specs/photo-library/spec.md) | Passed | Passed | The hub bookmark led to Library with project navigation available. |
| E10 · trash | Read retention and recovery choices, return without permanent deletion. | SEL-9, UNDO-1 · [photo-trash](../../openspec/specs/photo-trash/spec.md) | Passed | Passed | Empty trash explained 30-day retention. Returned to Library. No deletion tested. |
| E11 · similar | Check grouping and available keep or remove actions, leave without removing. | SEL-9 · [photo-library](../../openspec/specs/photo-library/spec.md) | Passed | Passed | One group with 39 photos. Alternatives to retain all or mark others were visible. Returned with no removal. |
| E12 · sort-out | Check first photo or empty guidance, leave the original intact. | SEL-9, UNDO-1 · [photo-library](../../openspec/specs/photo-library/spec.md) | Passed | Passed | The phone-photo queue was empty. No keep or delete committed. |
| E13 · map | Locate map scope, zoom controls and way back. Keep the current project unchanged. | SCREEN-1, KEY-12 · [photo-library](../../openspec/specs/photo-library/spec.md) | Blocked | Blocked | Initially no geotagged photos. Added four synthetic locations in C. Zoomed in and out, returned to the library. English zoom names in the German interface (D377, ax13 and dx13). |
| E14 · people | Open People, distinguish people from things and open a known or unknown group. | KEY-10, SEL-9 · [photo-recognition](../../openspec/specs/photo-recognition/spec.md) | Passed | Untested | People and things were distinct. Opened the known group from its card. Repeated on A in C (ax14p, four photos). |
| E15 · person | Inspect the current person and how to correct a match, return to People. | KEY-10, SEL-9 · [photo-recognition](../../openspec/specs/photo-recognition/spec.md) | Passed | Passed | Four photos, two confirmed and two to review. Distinguished forgetting, hiding and renaming before returning to People. |
| E16 · unknown | Read the unknown collection and availability of assignment, leave without assigning. | FB-21, SEL-9 · [photo-recognition](../../openspec/specs/photo-recognition/spec.md) | Passed | Passed | Two unknown photos from 29 December with assignment guidance. Returned to People without assigning. |
| E17 · matches | Inspect suggested matches, switch scope when offered, exit without sending. | SEL-9 · [photo-recognition](../../openspec/specs/photo-recognition/spec.md) | Passed | Passed | One confirmed and four proposals. Expanded comparison scope and left without answering. The phone required scrolling to the action. |
| E18 · color-profiles | Inspect profile types, how to start and switch to film without deleting a measurement. | KEY-10 · [color-charts](../../openspec/specs/color-charts/spec.md) | Passed | Passed | Camera, film and lookup table sections were distinguishable. Opened the film profile without deletion. |
| E19 · film | Read exposure pairs and status of the lookup table action, return without recalculating. | FB-16, SAVE-10 · [film-studio](../../openspec/specs/film-studio/spec.md) | Passed | Passed | Gold showed two missing photos and no finished result. Returned to profiles without recomputing. |
| E20 · switch | Choose a source in migration, inspect the next decision and back out before file access. | NAV-6 · [photo-import](../../openspec/specs/photo-import/spec.md) | Passed | Passed | Tried Lightroom Classic, distinguished catalog from folder and returned to source choice without file access. |
| E21 · share | Open the share receiver without files, distinguish the empty state from an import and return. | FB-16 · [photo-import](../../openspec/specs/photo-import/spec.md) | Untested | Passed | The empty share receiver explained the absence of files. Returned to Library on A and D (desktop return repeated on B in dx21done). |
| E22 · devices | Identify helper and storage actions. Leave without pairing a machine. | WORD-2 · [compute-helpers](../../openspec/specs/compute-helpers/spec.md) | Passed | Passed | Server ready. Helper and storage were disconnected. No machine paired. |
| E23 · this-phone | Check availability and backup status. Do not start a backup. | KEY-12 · [project-backup](../../openspec/specs/project-backup/spec.md) | Passed | Passed | Browser directed the user to the app. No backup started. Compare the separate native backup gap N08. |
| E24 · missing | Recover from an invalid address using the named action. | NAV-6 · [adaptive-layout](../../openspec/specs/adaptive-layout/spec.md) | Passed | Passed | The recovery action at an invalid address opened Projects. |
| E25 · project | Enter the project through its card, verify title, count and view. Open and dismiss the project menu. | SCREEN-1, KEY-12 · [project-photo-list](../../openspec/specs/project-photo-list/spec.md) | Untested | Untested | Studio Sommer 2025 showed 54 photos and a grid. Dismissed the menu with Escape or outside touch. Card entry repeated on both at revision B. |
| E26 · project | Filter photos, check the selected state, remove the filter and return to the same project. | KEY-1, SEL-9 · [project-photo-list](../../openspec/specs/project-photo-list/spec.md) | Passed | Passed | Five stars narrowed the project to 10 of 54. Clearing restored the same project and 54 photos. |
| E27 · project | Select three photos, inspect the export target, dismiss and clear selection. | SEL-9 · [photo-export](../../openspec/specs/photo-export/spec.md) | Passed | Finding | Selected 54, 53 and 52. The export listed three. Cancel and finish cleared selection. On Android marking the second photo moved the grid from y 109 to 137, undoing moved it back (D369). |
| E28 · project | Open detail, step forward and back. Check the active photo and return to the grid. | INPUT-4, KEY-1 · [mobile-photo-workflow](../../openspec/specs/mobile-photo-workflow/spec.md) | Passed | Passed | Detail moved from 54 to 53 and back using keys or swipes. Returned to the grid. A repeated landscape path used the visible Back control. |
| E29 · project | Inspect exposure and colour tools on a single photo. Return without changing adjustments. | KEY-12 · [photo-adjustments](../../openspec/specs/photo-adjustments/spec.md) | Passed | Passed | Opened Light, switched to Color and left without applying adjustments. The separate deselection path later exposed D373. |
| E30 · project | Check information and rating controls for the same photo. Leave without editing metadata. | KEY-14 · [photo-details](../../openspec/specs/photo-details/spec.md) | Passed | Passed | Test 54 showed 640 × 480 JPEG, three stars and unknown camera and date. No metadata changed. |
| E31 · project | Open Import, identify source and destination and cancel before transfer. | DLG-6 · [photo-import](../../openspec/specs/photo-import/spec.md) | Passed | Passed | The import named the project. Device and Library were offered and desktop also showed folder input. Left without importing. |
| E32 · project | Open social media image, inspect preview, formats, background and primary action. Cancel without output. | SCREEN-11, LAY-14 · [photo-export](../../openspec/specs/photo-export/spec.md) | Passed | Passed | One direct selection of 54 showed the 640 × 800 portrait preview, five formats, colour and output. Cancelled. See X1 for a different entry that failed. |
| E33 · creations | Choose New, inspect title and size, back out without a draft. | SAVE-10 · [drafts](../../openspec/specs/drafts/spec.md) | Passed | Passed | Inspected new draft, title and 4:5 format, then cancelled without an additional card. |
| E34 · collage | Check collage canvas, layers or settings and exit to drafts. | KEY-7 · [drafts](../../openspec/specs/drafts/spec.md) | Passed | Passed | The collage opened with four panels. Returned to the drafts list without output. |
| E35 · book | Check cover and page controls, select another page if present, exit. | KEY-7 · [drafts](../../openspec/specs/drafts/spec.md) | Passed | Passed | Book cover and page controls moved 1 to 2 to 1. Left without changing the book. |
| E36 · slideshow | Check scenes, preview and exit without rendering. | KEY-7 · [drafts](../../openspec/specs/drafts/spec.md) | Passed | Untested | Preview showed scene 1 of 3 and the six-second duration. Closed without rendering. Repeated the phone exit on C (ax36b, ax36c). |
| E37 · post | Inspect the single post, title, size and output, then exit. | KEY-7 · [drafts](../../openspec/specs/drafts/spec.md) | Passed | Untested | Inspected title and size. On C the phone revealed 1280 × 720 by scrolling. More actions offered JPEG, PNG and PDF. Cancel and return to project (ax37c–e). |
| E38 · galleries | Open the gallery list. Identify current audience and available actions. Do not publish. | FORM-17 · [shared-galleries](../../openspec/specs/shared-galleries/spec.md) | Passed | Passed | List distinguished local links and available actions. No publication. |
| E39 · gallery | Open gallery detail, verify feedback and edit entry, then return to the list. | KEY-12 · [shared-galleries](../../openspec/specs/shared-galleries/spec.md) | Passed | Passed | Inspected gallery detail with 12 photos, feedback, pending delivery and change entry. Returned to the list. |
| E40 · projects | Open settings, navigate personal and server options, close safely. | NAV-6, KEY-1 · [accounts](../../openspec/specs/accounts/spec.md) | Passed | Passed | Changed between personal and server settings. Phone required a horizontal swipe to reveal the server tab. Done closed settings. |
| E41 · projects | Open the assistant or setup, inspect guidance and exit before contacting a service. | LAY-13, KEY-1 · [chat-assistant](../../openspec/specs/chat-assistant/spec.md) | Passed | Passed | Setup led to assistant options and back. No provider contacted. |
| E42 · project | Open a multiple-photo comparison. Remove a pane and inspect focus and return. | KEY-1, INPUT-4 · [project-photo-list](../../openspec/specs/project-photo-list/spec.md) | Passed | Passed | Three panes. Removing 53 focused the control for 52. Back restored the original grid selection (dc3–5, a42b–c). |
| E43 · project | Open Versions, try a repeated name while loading and after a delayed response, keep original versions intact. | SAVE-10 · [photo-adjustments](../../openspec/specs/photo-adjustments/spec.md) | Untested | Untested | D on B and A on C. Held versions responses for 4.4 s in the client. A duplicate tap produced one PUT. Reentering the name offered Replace. Two explicit saves gave GET, PUT, GET, PUT, GET and one row. On A new text survived the pending reply. |
| E44 · projects | Inspect updates and pending work, dismiss a notice and verify space returns. | FB-4 · [app-delivery](../../openspec/specs/app-delivery/spec.md) | Passed | Passed | Read the new-device notice and update question, acknowledged test-device activity and postponed updates. Header space returned. No package installed by the updater. |
| E45 · library | Choose a share target, inspect the settings and cancel before delivery. | FORM-17 · [shared-galleries](../../openspec/specs/shared-galleries/spec.md) | Passed | Passed | Two marked photos opened a two-photo form. Cancel left the marks intact. D evidence T01L2/T12. A repeated with keyboard and a draft in X3. |

### First runs on additional profiles

| Case × profile | Action and acceptance | Rules and specification | Result | Observation |
| --- | --- | --- | --- | --- |
| E06 × AL | Open the library and switch sources through Projects, Dates and Folders. Return to All. Check selected state and tap size. | SPACE-2 KEY-12 · photo-library | Passed | Projects, Dates, Folders and All. Left rail and four controls remained reachable. All returned 58. |
| E08 × AL | Open a photo, move one frame and back, enlarge and pan, fit and close. Check restored context. | INPUT-4 KEY-1 · mobile-photo-workflow | Passed | 53 → 54 → 53, enlarged to 1.7×, vertical drag moved the crop. Fit and Back restored focus on 53. |
| E28 × AL | Open detail, step forward and back. Check the active photo and return to the grid. | INPUT-4 KEY-1 · mobile-photo-workflow | Passed | 54 → 53 → 54. Repeated the path with the top-left Back control to verify the grid return. |
| E29 × AL | Inspect exposure and colour tools on a single photo. Return without changing adjustments. | KEY-12 · photo-adjustments | Finding | After clearing other marks, only 54 was marked. Edit opened 53. Light → Color → Light and Back worked (D373). |
| E32 × AL | Open social media image, inspect preview, formats, background and primary action. Cancel without output. | SCREEN-11 LAY-14 · photo-export | Finding | Five formats visible, colours and output below the bottom. The chosen photo was also wrong (D373, D376). |
| E32 × A2 | Open social media image, inspect preview, formats, background and primary action. Cancel without output. | SCREEN-11 LAY-14 · photo-export | Finding | Title column only 70 px, split into six short lines. Scrolling reached five ratios, colours and the footer (D374). The deselection entry also showed 53 (D373). |
| E32 × D2 | Open social media image, inspect preview, formats, background and primary action. Cancel without output. | SCREEN-11 LAY-14 · photo-export | Passed | Portrait preview beside five ratios. Choosing Sand changed the preview. Tab exposed Border and the footer. Escape returned to the grid. |
| N01 × N | Start without a server and find the local library. Do not enrol or import. | WORD-2 · mobile-photo-workflow | Passed | First launch opened zero projects without a login. Bottom navigation opened the empty local Library. |
| N02 × N | Open settings, verify Back returns one level at a time and reopen without a reset. | KEY-1 · accounts | Passed | More → Settings. Selected dark. Back returned to Library. Reopened and selected German. Appearance persisted. |
| N03 × N | Inspect system permission request and deny, then check recovery and cancellation. | WORD-2 · mobile-photo-workflow | Finding | Android offered all, selected or denied. Denied. App stayed usable but instructed the person to open the other edition (D371). |
| N04 × N | Background and resume, rotate to landscape and return. Preserve the active area. | LAY-14 · adaptive-layout | Passed | Backgrounded with Home, resumed in landscape. Back returned to the left rail. Portrait restored bottom navigation with dark mode. |
| N05 × N | Use a locked test account with large text in landscape. Reach Unlock by scrolling and authenticate. | LAY-14 WORD-2 · accounts | Blocked | Scrolled to app lock. Android has no system screen lock. The disabled option correctly explained this prerequisite. No credentials or biometric settings changed. |
| N06 × N | Choose a disposable image and use select, edit, return with system Back. Verify no other image changes. | SEL-9 · mobile-photo-workflow | Passed | Marked the one imported photo. Changed exposure 0 → +1.45 EV, checked the brighter preview and chose Undo. 0.00 EV and original appearance returned. System Back retained the one mark. |
| N07 × N | Check Android share sheet, received batch, cancellation and retry with synthetic files only. | FB-21 · photo-import | Blocked | Explicit Android SEND, one synthetic JPEG. Missing URI grant gave a readable retry. With grant, preview showed one image. Cancel returned to zero projects. Retried, created one named project and verified one image. Android chooser and multiple-file batch not exercised. |
| N08 × N | Interrupt backup and restore connectivity. Verify queue, notification and account isolation. | WORD-2 · project-backup | Blocked | This phone explicitly said no server and no backup. The offline build cannot test a queue, notifications or account switching. The edits-file refusal is X2. |
| N09 × N | In the native library read source button bounds and active source without accessing personal photos. | SPACE-2 · mobile-photo-workflow | Passed | After importing one image, switched All → Projects → Date → All. Android accessibility bounds at 2× were 88 × 88, 130 × 88 and 110 × 88 physical pixels. Active outline moved. No folder control here. |
| N09 × O | In the native library read source button bounds and active source without accessing personal photos. | SPACE-2 · mobile-photo-workflow | Stale | Read-only comparison of older 0.55.0. Its 38 px row cannot certify this package or reopen a defect on 0.56.0. |

### Repeating incomplete steps

| Build | Pairs and result | Observed outcome |
| --- | --- | --- |
| B | E21 D, E25 D and A, E43 D passed | Library exit used. Project card reached the 54-photo project. Version A offered Replace after the response. |
| C | E01 D and A, E13 D, E14 A, E36 A, E37 A, E43 A passed. E13 A finding D377 | Corrected login reached three cards. Both map views zoomed in and out. Person opened from the card. Movie preview closed. Post exposed all output types. Duplicate version submission issued only one write per explicit save. |

### Additional transitions and rechecks

- **X1, B → C, A/AL.** Mark 54, 53, 52, 51, 50. Remove 50, 51, 52, 53. One checkmark remains on 54. Before the fix the export thumbnail showed 54 but the social canvas and Edit showed 53. Cancel before saving. On C the thumbnail, canvas and Edit all showed 54. Back retained the mark. With 53 and 54 marked and 54 removed, Edit showed 53. No real file sent.
- **X2, N.** With access denied, the imported test image could still be edited. The reminder and **This phone → Save as a file** exposed the same English Android refusal on a German screen. No save recorded. The recovery text has a component-level guard. A fresh package must still confirm the localized prompt, denial, grant, retry and restored file.
- **X3, C, A.** Library → mark two → More → Share gallery. Typed two sentences with the real Android keyboard open. Back hid the keyboard. Cancel asked about unsaved changes. Cancel again restored the message. Explicit discard returned focus to More with both marks. Finished with no marks or publication.
- **E32, C.** Portrait at 200% wrapped “Bild für soziale Medien” into two lines. At 743 × 280 the normal-size sheet put the full preview beside five formats and all five colour controls, with both actions visible. Chose 1:1 and charcoal, rotated to portrait and confirmed the choice, focus and 640 × 640 preview survived. Cancel led back to one selected image. Desktop enlarged text was a root-size simulation, not a Windows scaling test.


## Finding and repair

Each D number is the work item in the [register](findings.md). Codex owns these repairs on `fix/device-review-20261230`. The target is the release containing this follow-up. Independent human sign-off is unassigned. The reproduction and affected profiles, acceptance condition, guard and observed result are below and in the [delivery evidence](review-device-sharing.md).

| ID | Weight | Reproduction and impact | Rule | Acceptance and affected uses | Guard and recheck |
| --- | --- | --- | --- | --- | --- |
| D293 | High | W T05. A show-only preset promised no download even while the payload allowed full size. | FORM-17 | Present the actual settings and let the visitor download only where enabled. | ShareGalleryDialog and T05, T07 W2–W3 |
| D294 | High | W T06. Selection silently enabled persistent comments and marking. | FORM-17 | Each permission follows its own switch in either order. Verify owner, request, saved row and visitor. | T06, 24 combinations on W2 and W3 |
| D295 | Medium | W T03–04. Downloads moved the next permission 108 px. Selection moved its own trigger 98 px. | LAY-17 | Controls keep position and remembered size and count in both directions. | Reopened on W2. W4 positions 438, 586, 688 and 748 stable at scroll 936 |
| D296 | Medium | W T08a. Late list moved the first question 82 px. | FB-4, LAY-17 | Reserve space before data arrives. Do not shift the question or title. | W4 delayed list, positions stable |
| D297 | Medium | W T08b. A late estimate moved a permission 28 px. W2 reverse transition forced scroll from 1187 to 1033 and hid a warning. | FB-4, LAY-17 | Expose both warnings before submitting. Restore scroll and focus after opening cost details. | Reopened on W2. W4 tested warnings, stale replies and scroll 0, 468, 936 |
| D298 | Medium | W T09. Title, access, permissions and costs ran together. | LAY-15 | Give each decision a named group. Check the longest text, warning and return. | T09 W2 and W4 |
| D364 | High | T12, W. Escape silently threw away a multi-sentence visitor note in both creation and editing. | DLG-7, SAVE-3 | Ask before discarding. Cancel retains the note, explicit discard returns the marks. | ShareGalleryDialog, Galleries. W2 and X3 on C. |
| D365 | Medium | E01, D and A. A syntactically valid but refused email address showed a generic 422 with no field to correct. | FORM-15, KEY-1 | Name the field, select its text, keep the rest of the form and let a corrected submission proceed. | accounts, both login forms. C reached Projects on both profiles. |
| D366 | High | T05, W. Owner saw a persistent 0 of 1 failure despite a ready photo and working visitor download. | FB-4, FB-7 | Show preparation while pending. Reopen and compare owner, stored result and visitor before reporting success or failure. | Backend gallery tests, W2–W4 including a real local JPEG. |
| D367 | Medium | T01, T05, T06, W. Closing the creation receipt left focus on the document. Tab jumped to a device notice. | KEY-1, DLG-6 | Restore the initiating button after either exit when it still exists. Keep the marks. | ShareGalleryDialog, W2–W4. |
| D368 | Low | E03, A. Empty results read “0 von 3 Projekte”. | WORD-2 | Use grammatical singular and plural for the complete phrase. Clear the query to restore all cards. | ProjectIndex. B showed “0 von 3 Projekten” and returned three cards. |
| D369 | Medium | E27, A. Showing Compare on mark two moved the first row 28 px and Done 30 px under the finger. | LAY-17, SEL-9 | Reserve Compare. Enable only for two to four comparable photos. Exercise both directions through five. | CullingBar. B measured grid y 137 and Done y 89 at 0,1,2,3,4,5,4,3,2,1. C repeated the five-to-one path. |
| D370 | High | T11, W2. After a delayed 503 the only error was at y 1153.5 below the visible edge at 798. A person could resubmit blindly. | FB-7, SAVE-3 | Focus and describe a visible error by the actions. Keep inputs. Retry once and check receipt, saved gallery and visitor. | ModalShell, ShareGalleryDialog, Galleries. W4 create, edit, add and simulated publish. |
| D371 | High | N03. Android denied access. Instructions named Arciva even though the app was Arciva Local. A person could grant access to the wrong edition. | WORD-2, TRUST-2 | Direct people to App info from the current app icon. Test denial with both editions installed. | ThisPhone. Code checked. New APK recheck open. |
| D372 | Medium | X2, N. The German edits reminder and save card printed an English Android error about unreadable originals. The user had no recovery instruction. | WORD-2, FB-7 | Explain how to check the running edition’s access. Preserve edits and keep the save pending until successful. | editsFile. Simulated refusal and retry passed. New APK recheck open. |
| D373 | High | X1, E29 and E32. Removing the active mark left one checked file but opened another in Edit or social export. Draft creation shared that target. | SEL-9, SCREEN-11 | Use the sole remaining mark for editing, export and drafts. Cancel must retain it. Also remove the other mark first. | projectGridMenu. C on Redmi verified Edit and export in X1. Draft targeting guarded by tests. |
| D374 | Medium | E32 A2. A hidden assistant placeholder left only 70 px for a six-line German title with split words. | LAY-14, SCREEN-11 | Give the title a full row with large text. Keep Close, ratios, colours and output reachable by scrolling. | Visual check at 360 × 687 with 32 px default. C title occupied two lines. |
| D375 | Medium | V1 and V2. Clearing either empty visitor filter or closing the sent confirmation dropped keyboard focus on the body. | KEY-1, KEY-13 | Return to the active All filter or the visible sent status when the opener disappears. | VisitorPage. V4 verified both filters and the status after Done. |
| D376 | Medium | E32 AL. Browser bars left 743 × 280. Background started below the visible sheet. Primary action began at y 438. | SCREEN-11, LAY-14 | Keep preview, five formats, swatches, custom colour and output together. Rotate with a non-default choice. | Landscape audit at 743 × 280. C rechecked on Redmi in both directions. |
| D377 | Low | E13 A. Both map zoom controls had English tooltips and accessible names on an otherwise German page. | WORD-2, KEY-12 | Translate native Leaflet titles and names on both the map and place picker. Exercise both zoom directions. | mapControls and physical map recheck. |

## Independent recheck

The lead agent repeated the photo target repairs from a separate implementation agent on real hardware. A second agent operated the delivery and visitor cases independently of their implementer. Tests for the remaining items and self-checks are recorded as such. All dates in this log are 30 December 2026.

| Repairs | Build and affected paths | Result and remaining evidence |
| --- | --- | --- |
| D293–D298, D364, D366–D367, D370, D375 | W2, W3 and C. Original, return and related create, update and visitor actions in [the ledger](review-device-sharing.md#integrated-recheck-of-the-four-remaining-findings) | W4 and V4 passed 11 targeted repeats. Human review, a real hosted account and a complete rerun of all options on C are missing. |
| D365, D368–D369 | B and C, E01, E03, E27, X1 | Main reviewer confirmed the corrected entry on both, the German phrase and stable multi-selection on the phone. |
| D371–D372 | N at the original revision, C component checks | Updated APK required to confirm native copy and recovery. No claim that web Chrome tested native permissions. |
| D373–D374, D376 | C, X1 and E32 | The selected photo matched on the device. Rotation, the enlarged title and action visibility passed. No final shared file was inspected. |
| D377 | Map follow-up `6c38ac632` | Both German titles and accessible names matched on the device through Chrome inspection. The tab was in the background. The place picker uses the same hook and requires a separate pointer pass. |

## Validation

- `python tools/check.py` against `320466c2b` with added tests for mobile editing, sharing, visitor, translations and design-system rules. Frontend 541 tests across 33 files, backend 28 tests plus 28 subtests, website 7 tests. Formatting, Python and frontend static checks passed. The earlier focused run covered 166 frontend tests. A separate seven-test focused run covered the map.
- `pnpm exec tsc -b` and both production builds. The Node test runner passed nine tests in `tools/ux-audit/{audit,inventory}.test.js` with concurrency set to one. `node tools/ux-audit/audit.js` completed 119 checkpoints on seven browser layouts before and after the main corrections, with the extra 743 × 280 landscape assertion on the second run. No horizontal overflow, offscreen control or split navigation word was reported across those checkpoints. Signed-out requests initially returned 401. The size heuristic still flags narrow desktop range inputs and panel splitters. Measurements of those elements alone do not prove their hit areas. Keep pointer checks open.
- Reproductions included a failing mobile selection test before D369 and two backend cases before D366. Several first attempts to run tests waited behind another checkout. The gallery failure and phone permission text were reproduced in the running products before changes. A disconnected Android debugging connection interrupted one attempt. Reconnected and repeated from a known selection, recording the count and position at each step.
- The 24 permission combinations are controlled runs in a real browser. The additional visitor script used five simulated sizes. Neither is counted as a human walkthrough. The documentation guard initially read command-line flags in the log as CSS variables. Rephrased the commands and reran the checks. Full repository checks on the final revision remain a CI responsibility.

## Gaps and sign-off

| Gap | Evidence still needed | Owner and date |
| --- | --- | --- |
| N05, N07 and N08 | A locked test handset with large text in landscape. Actual Android chooser, multi-file batches, partial access and revocation. A server-enabled isolated package for offline backup, restart, notification, account isolation and reconnection. | Device acceptance unassigned, recorded 30 December |
| Native recheck | Repeat N03 and X2 on the corrected build. Confirm both permissions paths, successful file creation and restore. Test other Android versions and iOS independently. | Device acceptance unassigned, recorded 30 December |
| Human and platform coverage | Independent user prediction and error recovery, Windows with keyboard and mouse, other browsers, TalkBack and desktop screen readers, text scaling and reduced motion. Check the keyboard-covered project footer, desktop splitters and range controls. | Independent reviewer unassigned, recorded 30 December |
| Wider inventory | Untested gates, variants, first-run setup, roles, secondary menus, long and empty states, slow or interrupted mutations, destructive recovery, external services and earlier findings. Expand the plan per control and profile. | Product acceptance unassigned, recorded 30 December |

- [x] Each of the 149 starting pairs has one initial entry. Additional builds and exploratory observations remain separate.
- [ ] Every inventory item and required profile has a complete current result. The application cannot be marked fully covered.
- [ ] A person has reviewed the inventory, evidence, assignments and unresolved observations.
- [ ] All fixes have independent confirmation on one integrated revision. Final acceptance remains open.
