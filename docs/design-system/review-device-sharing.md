# Gallery delivery on a desktop, 30 December 2026

Part of the [application walkthrough](review-device-2026-12-30.md). Initial agent-operated walkthrough on `7608b04cc`, version 0.56.0. W is the Linux T3 Preview Chromium 158, 1440 × 900 CSS pixels, English, light theme, 16 px default, normal motion, no chat, pointer and keyboard. Local synthetic owner and separate private visitor profile on the loopback alias. Visitor could not read projects (401). No connected gallery host or real client. Initial run by a separate reviewing agent with knowledge of the specification and prior findings. A human participant is still required.

## Walkthrough

1. **T01P1**. I opened the populated project with 54 photos. One was selected. Share and print offered print for one and gallery for 54. The latter opened Share 54 photos. This matches adaptive-layout. For a one-photo delivery the project takes a detour through filtering or Library. I cancelled with Escape before sending 54. Focus returned to Share and print.
2. **T01P2, T02S/C/D**. I added a second thumbnail via its circular marker and reopened Share. Both the command and dialog counted two. On a fresh form Show only, 30 days and all four optional permissions off were selected. Client selection activated selection and comments, without download or stars. Escape returned to Share and print. Enter, End and Enter reopened a new form. Delivery activated download at Full size, with selection, stars and comments off. Escape kept both photos selected.
3. **T01L2, T12**. From Projects I chose Library, Select, then two test photos. The count was two next to Share gallery. The dialog was Share 2 photos. Starting in the dialog I used Tab to Close, Gallery, the chosen purpose and the audience. Down selected Only on this computer. I tabbed through Title and sender, typed a two-sentence message into the visitor text area and tabbed through expiry and password. Space enabled downloads. Tab entered For screens and Right chose Full size. Shift+Tab then Space switched it off. Tab skipped the hidden size and reached selection. Focus was visible. Escape from there returned focus to Share gallery. Enter reopened the dialog with a blank message and the audience reset to Internet. There was no discard question. **D364, high**, DLG-4. Keep unsent work for the same selection or ask before dropping it. Exercise Escape, Cancel, close button, Android Back and outside click if supported. Check the same decision in edit dialogs and after setup. Guard by typing a message and cancelling or retaining the pending draft by name.
4. **T03 and T04**. I used the bottom of the form to control downloads and selection, tried both download sizes and entered 1 as the selection target. The choices were remembered. The moving controls and their neighbours are recorded below. An unrelated change of comments was easy to miss because it fell below the fold. **D295**.
5. **T06**. Turning selection on turned comments on. Turning selection off left comments on. I explicitly disabled comments while selection was on and then disabled selection. Both stayed off. Enabling comments first, enabling selection and disabling it again left comments on. Even after an explicit refusal, turning selection on again permitted comments. I returned to selection off and comments on by only toggling selection. I predicted comments would be allowed from the lower controls, despite the Show only card. I created a local test link with two photos. The persisted state allowed comments, denied selection, stars and downloads and kept 30 days. An unauthenticated visitor saw two photos, a gallery comment field, and Point and Area when opening the first photo. This confirms **D294** beyond a simulated request. No comments were sent. Escape closed the visitor viewer.
6. **T01L1 and T05, prediction before creation**. I removed the second mark in the Library. Share 1 photo opened. I kept Only show photos, selected Only on this computer, changed the title, enabled downloads, chose Full size and checked the three other permissions were off. I predict one full-size download, no feedback, private to this computer, 30 days. Scrolling to the top explicitly promises no download in the highlighted purpose card. The text is still wrong even just before creation. **D293**.
7. **T05 outcome**. The real local create request named one file and set download and full-size true. Selection, stars, comments and host were false. The saved row and Change gallery agreed. Expiry was 29 January 2027, 30 days after creation. I opened the visitor view in an isolated profile on a second loopback hostname. I selected the thumbnail and opened the photo. The three visible download actions (all, selected and single) each returned HTTP 200, JPEG 640 × 480, 18,281 bytes when fetched into memory. The visitor had no feedback or send action. A 640 px test original cannot distinguish resizing algorithms. Full size was verified in the request, stored flag and returned dimensions. Only local delivery was tested.
8. **D366, high**. In the same T05 outcome the owner saw both Gallery created and a failure saying only 0 of 1 could be prepared. The warning instructed me to refresh copies and add missing photos again. It was still there after more than 25 s while the visitor already had the download. The saved row held one prepared photo and no error. A new owner list read showed ready and 1 of 1. Relative to the local create request, it ended at 447 ms, with list reads at 457–564 and 595–781 ms. No later automatic list request appeared before the independent check at 34.1 s. The exact initial response body for that failure was not intercepted. Show the real status and reconcile a short render with the final result before suggesting recovery (FB-4, KEY-12, REVIEW-6). Guard the race between the final write and an overlapping list response.
9. **D367, medium**. In both T06 and T05, after creating the gallery I closed Gallery created via Escape or Done. Focus landed on the document body. The next Tab after Done reached Look at the devices at the top. The original Share gallery button remained available with the same selection. In comparison the first unsent Escape returned me to it directly. Keep the initiator across both dialogs and return focus to it (DLG-7, KEY-1). Check Escape, Done and the close icon on the success screen.
10. **Existing settings**. I opened Shared galleries, the gallery actions menu, then Change gallery. It showed Full size, no feedback and the expected expiry. I repeated the two toggles there. A newly typed two-sentence message was lost on Escape and reopening with the keyboard. D364 also affects editing. For the other gallery the same path showed only comments enabled. Nothing was changed in either saved gallery.
11. **T08a**. A cold direct project opening with the list alone held back for 1.6 s made the selector shift the first question. **D296**. The host response had already shifted the title independently. See measurements.
12. **T10O**. On a disconnected server I kept Internet selected, entered a long title, used Shift+Tab to reach Set up now, pressed Enter, read the hosting and cost explanation, and pressed Escape. This returned to the gallery with title and photo count intact. The main action remained disabled for Internet. I chose local for the genuine create runs. I did not contact a hosting service or pay for it.
13. **T08b, T09**. For this isolated check only, I returned local fixtures for connection, space and estimate. Publishing was blocked. A stale large estimate arriving after switching back to For screens did not overwrite the visible estimate. On a fresh delayed trial both checkboxes moved with the new estimate (**D297**). I filled a 111-character title, sender, 139-character message and generated disposable password in the browser fixture and enabled all four capabilities by clicking the form. I set Full size and inspected the 54-photo dialog from top to bottom. Storage and daily-limit warnings appeared between the download choice and feedback. The only group captions concerned purpose and audience. No headings marked the message, access settings, permissions or storage, so reviewing feedback meant reading past both long orange notices. Create link still stood out in the footer and all choices were reachable after scrolling. **D298**. I left without publishing.

## Movement on the initial build

The agent pressed controls using Preview. An observer sampled position on animation frames. Values are CSS pixels from the top of the viewport, sampled before, after and at settlement. Scroll was set at the start of a trial, using the scroll container directly where needed. In these runs its top edge was 102, the dialog height 852 and primary action y 815. Add scroll and subtract 102 to get coordinates in the scrolling content. Values omit repeated identical sampled frames. No claim is made for unsampled frames.

| Case and action | First target y | Next y | Scroll | Pointer, focus and state |
| --- | --- | --- | --- | --- |
| T03 enable downloads | 532 → 532 | 588 → 696 | 698 | Pointer and focus on downloads. For screens shown |
| T03 disable full-size downloads at end | 408 → 532 | 588 → 588 | 822 → 698 | Pointer over password area. Focus stayed on downloads |
| T03 reverse | 532 → 408 | 588 → 588 | 698 → 822 | Pointer over size hint. Full size restored |
| T04 enable selection | 588 → 588 | 644 → 742 | 698 | Trigger stayed focused. Comments enabled too |
| T04 disable after entering 1 | 490 → 588 | 644 → 644 | 796 → 698 | Pointer over password hint. Focus stayed on selection |
| T04 reverse | 588 → 490 | 644 → 644 | 698 → 796 | Pointer over count label. Count 1 restored |
| Edit T03 disable and restore download | 600 → 600 → 600 | 764 → 656 → 764 | 0 | Full size restored |
| Edit T04 disable selection | 538 → 636 | 692 → 692 | 226 → 128 | Pointer over For screens, focus on selection |
| T08a first question and title | 190 → 190 → 204 | 690 → 760 → 774 | 0 | Focus on dialog. Host first, then existing galleries. One select became two |
| T08b selection and stars, standard delay 4.5 s | 588 → 616 | 644 → 672 | 608 | Point initially on selection no longer over the control. Focus on dialog |
| T08b selection and stars, full size then warnings after 1.3 s | 588 → 604 → 758 | 644 → 660 → 814 | 744 | Original selection point over warning. Focus on Full size |
| T08b rapid full size then screens | 588 → 604 → 588 | 644 → 660 → 644 | 744 | Focus returned to For screens. Smaller estimate remained |

The default download and selection controls in the long creation form were below the viewport at scroll position zero and halfway down. For the edit form only the sampled positions above are evidenced. The whole REVIEW-4 matrix remains open.

## First independent recheck

W2 is the working tree against `7608b04cc`, build at 09:42 (client index-C5qktoJn and start-DZO8y8yL), the updated server, an isolated copy of the synthetic data and a new preview tab. Same viewport, language, light theme, font size and input as W. The plan was copied before loading this build.

1. Library → Select → two photos → Share gallery. The dialog named two photos. I navigated by Tab to the title, sender and text, entered 125 characters, chose this computer with Down and tabbed through expiry and password. I enabled downloads with Space, selected Full size with Right, used Shift+Tab then Space to disable, and Tab went straight to selection. Escape opened Unsaved changes. Escape again retained the text, target and audience, and Tab skipped the hidden count. On the footer Cancel asked again. I tabbed to Discard changes, confirmed and focus returned to Share gallery. Enter reopened with a fresh blank draft. D364.
2. With two selected I tried the same controls at scroll 1026. Download y 438, selection 586, stars 688, comments 748. All remained there during and after toggles. Focus and hit target stayed on the trigger. I re-enabled downloads and found Full size retained. The selection target 1 returned after off and on. Selection no longer enabled comments. I enabled comments first and cycled selection, then explicitly withdrew comments. I cycled selection once more. Both ended off. I chose local and sent. The request had no active size, count or feedback permission. The visitor saw just two Open photo buttons. The creation status changed from rendering 0 of 2 to ready 2 of 2 without a false failure. Escape returned to Share gallery. D294, D295, D366 and D367.
3. I removed one mark and reopened. Share 1 photo, local audience, 30 days, show-only preset with download subsequently enabled and changed to Full size. At the top the card now read Deliver finished photos and full-size downloads only. Before creating I expected exactly that, with no selection submission, stars or comments. D293.
4. The T05 request, persisted row and reopened settings agreed. A fresh visitor again saw the same one photo. All, selected and single downloads returned the test JPEG at 640 × 480. I saw no controls to submit a selection or send comments. For this single-photo render the owner read 0 of 1 in progress and then ready, with no error. The final owner list response was ready 1 of 1 after about 2.8 seconds. Done restored focus to Share gallery.
5. For **T07** I used a controlled browser sweep alongside the manual walkthrough. Each case selected all three presets in order, rebuilt one configuration in the owner form, chose local and gave the one-photo gallery a unique synthetic title. I compared the control state, the actual outgoing settings, a fresh read of the saved settings and the actions rendered for an independent visitor. The test clicked through the real dialog in the browser DOM and used a separate private tab. It did not use physical pointer input for all 24 cases. A request to the project list returned 401 on every visitor page. I checked for the single and aggregate download actions, Send selection, stars, gallery comments and marking a position in the viewer. Every offered single-photo download was read into memory. Neither the presence of a selection mark for a download nor a star was counted as permission to send a selection.
6. On the all-enabled example I additionally followed the photo directly in Preview. Select requested a visitor name. Cancel left the photo unselected. Activating the fifth star requested a name again. After entering a test name and continuing, five stars became active. I chose the photo, marked a point, removed the point, returned to the grid, opened Send selection and left at the confirmation step. No message was sent to a person.
7. For **T11**, I forced only the first local creation response for a new delivery title to HTTP 503 after 1.1 s. The form prevented closing while sending. The title, local scope, 30 days, one photo and Full size survived. **D370, high.** With Link access visible at scroll 564.5, the only error was at y 1153.5. The scroll area stopped at 798. Focus returned to the dialog and Create link became available again. There was no visible explanation. I retried, and the sole real send produced one local delivery. The visitor saw a download for exactly one photo and no feedback. Shared galleries → Actions → Change gallery showed the same date and Full size. Edit at scroll zero showed the same defect on a rejected save. Its alert was at y 1142 after a 660 ms simulated refusal. A visible, announced retry with the draft and target preserved is required (FB-7, SAVE-3).
8. The edit form kept download at y 470, selection at 586, stars at 688 and comments at 748 with scroll 352. Both switches retained focus, the hit target and their remembered values after toggling twice. Full size and a count of one returned. Escape with a modified note opened Unsaved changes. Escape again kept all 110 characters and the selection. I explicitly discarded. Focus returned to the actions menu button. D364.
9. From a cold project with one selected, Share gallery of 54 photos still led to Share 54 photos. I delayed only the gallery list by 1.6 s. The question and title were y 204 and 546 at scroll zero throughout initial, delayed and settled frames. No movement while the list loaded (**D296**). I typed a long title, tabbed to host setup and escaped back with all 54 photos and the title intact. I declined to set up a paid host. With two marked photos the project command and dialog each said two. The client preset still granted selection and comments only.
10. I repeated the connected-host presentation with isolated simulated estimates and publishing blocked. The form now had separate headings for Gallery details, Link access, Visitor permissions and Storage and traffic (**D298**). A 4.5 s normal estimate kept selection and stars at 489 and 591 while scroll was 1033. Enabling Full size kept those coordinates when the 1.3 s warning arrived. However the combined warnings started at y 762 and ended at 932, below the visible edge at 798. After scrolling to the end and switching back to For screens, scroll jumped from 1187 to 1033. I repeated this with a long title, visitor text, test password and every permission. Turning off downloads after reading both warnings moved its checkbox from y 187 to 341, selection from 335 to 489 and stars from 437 to 591. The pointer was now over the password hint. The footer stayed at 815 and dialog height at 852. This reverse case kept **D295 and D297 open** despite the movement on the forward path being fixed. No host was actually connected.

## Integrated visitor recheck

On `22be61e56`, W3 used the same desktop profile, a fresh fixture, the changed visitor (PHOTO-12), updated server and app bundle index-Dr2m8YQK. W2 and W3 ran against different isolated databases. No gallery was published. Only local loopback links were used. All 24 combinations were entered and read again, including a new private visitor. I followed the one and two image routes manually in addition to the controlled sweep.

- **T05**. With one mark in the Library, Share 1 photo, local, 30 days, show-only then full-size downloads, the selected purpose read Deliver finished photos. I again expected an individual download and no feedback permission. The request agreed. The visitor saw a single image fully visible at 960 × 720, starting at x 44 and y 68. No scrolling was needed to open it. Download photo was immediately available without choosing a set. That link and the open-photo download returned JPEG 640 × 480 with 18,281 bytes. The viewer offered no selection, stars or comments. The owner dialog went from rendering to ready and Done returned to the Share gallery action. Change gallery still showed Full size and 29 January 2027. The one-image label changed from the older Download all to Download photo. The first scripted S000 read missed this renamed link, which I checked in the UI and re-read on the same visitor page with the corrected locator.
- **T06**. I marked two photos, enabled and disabled selection with comments off, explicitly enabled comments, repeated the cycle, then disabled comments. Only this computer and Show only were selected. The outgoing permissions were all off, and the visitor saw only the two photo buttons. Escape after creation restored Share gallery. The reopened settings kept all extra permissions off.
- **T04**. With two marked photos and a target count of one I toggled selection off and on. Selection stayed at 586 and stars at 688 with scroll 924, retaining target 1 in the request. The visitor could mark both images, saw that one more than agreed was selected, and reached Send 2 photos in the confirmation. Escape left the owner read with no selection submitted.
- In the all-enabled single-photo view I used the visible circle to select. The name prompt opened, Escape dismissed it, the circle regained focus and Send selection remained disabled. The new open viewer offered the download, stars and placement controls. On all 26 T05, T06 and T07 creation cases, no failed render response was observed. In the scripted sweep the first four DOM activations left focus on the prior thumbnail. DOM click does not move browser focus. For subsequent controlled activations I focused the button before clicking it. The pointer and keyboard focus checks above are separate evidence.
- **T10U**. In the separate non-owner fixture with the same build I chose Library, Select, a photo, Share gallery and scrolled to Link access. The Internet option was disabled. The explanation names the server owner. Clicking the disabled option and using Up from Only on this computer left the latter checked. Set up now was absent. Escape returned to Share gallery.

## Permission evidence

All T07 combinations below were untested in W. Each W2 and W3 row has a fresh local creation request, persisted permission read via the gallery list and visitor read at profile W's size. 0 means no download, S means screen and F means full. Three flags follow in order for sending a selection, stars and comments with location marks. Visitor results show HTTP 200 on the enabled single download or absence of that action. Dashes denote a missing action as expected. I verified the presence or absence of the actions and the actual offered download, without posting each possible feedback combination or attempting unoffered requests. An identical small source cannot establish how a high-resolution original would scale.
| T07 outcome | W2 form / sent / saved | W2 visitor | W3 form / sent / saved | W3 visitor |
| --- | --- | --- | --- | --- |
| T070000 | 0000 / 0000 / 0000 | Off · — · — · — | 0000 / 0000 / 0000 | Off · — · — · — |
| T070001 | 0001 / 0001 / 0001 | Off · — · — · Comments + mark | 0001 / 0001 / 0001 | Off · — · — · Comments + mark |
| T070010 | 0010 / 0010 / 0010 | Off · — · Stars · — | 0010 / 0010 / 0010 | Off · — · Stars · — |
| T070011 | 0011 / 0011 / 0011 | Off · — · Stars · Comments + mark | 0011 / 0011 / 0011 | Off · — · Stars · Comments + mark |
| T070100 | 0100 / 0100 / 0100 | Off · Send · — · — | 0100 / 0100 / 0100 | Off · Send · — · — |
| T070101 | 0101 / 0101 / 0101 | Off · Send · — · Comments + mark | 0101 / 0101 / 0101 | Off · Send · — · Comments + mark |
| T070110 | 0110 / 0110 / 0110 | Off · Send · Stars · — | 0110 / 0110 / 0110 | Off · Send · Stars · — |
| T070111 | 0111 / 0111 / 0111 | Off · Send · Stars · Comments + mark | 0111 / 0111 / 0111 | Off · Send · Stars · Comments + mark |
| T07F000 | F000 / F000 / F000 | 200 · — · — · — | F000 / F000 / F000 | 200 · — · — · — |
| T07F001 | F001 / F001 / F001 | 200 · — · — · Comments + mark | F001 / F001 / F001 | 200 · — · — · Comments + mark |
| T07F010 | F010 / F010 / F010 | 200 · — · Stars · — | F010 / F010 / F010 | 200 · — · Stars · — |
| T07F011 | F011 / F011 / F011 | 200 · — · Stars · Comments + mark | F011 / F011 / F011 | 200 · — · Stars · Comments + mark |
| T07F100 | F100 / F100 / F100 | 200 · Send · — · — | F100 / F100 / F100 | 200 · Send · — · — |
| T07F101 | F101 / F101 / F101 | 200 · Send · — · Comments + mark | F101 / F101 / F101 | 200 · Send · — · Comments + mark |
| T07F110 | F110 / F110 / F110 | 200 · Send · Stars · — | F110 / F110 / F110 | 200 · Send · Stars · — |
| T07F111 | F111 / F111 / F111 | 200 · Send · Stars · Comments + mark | F111 / F111 / F111 | 200 · Send · Stars · Comments + mark |
| T07S000 | S000 / S000 / S000 | 200 · — · — · — | S000 / S000 / S000 | 200 · — · — · — |
| T07S001 | S001 / S001 / S001 | 200 · — · — · Comments + mark | S001 / S001 / S001 | 200 · — · — · Comments + mark |
| T07S010 | S010 / S010 / S010 | 200 · — · Stars · — | S010 / S010 / S010 | 200 · — · Stars · — |
| T07S011 | S011 / S011 / S011 | 200 · — · Stars · Comments + mark | S011 / S011 / S011 | 200 · — · Stars · Comments + mark |
| T07S100 | S100 / S100 / S100 | 200 · Send · — · — | S100 / S100 / S100 | 200 · Send · — · — |
| T07S101 | S101 / S101 / S101 | 200 · Send · — · Comments + mark | S101 / S101 / S101 | 200 · Send · — · Comments + mark |
| T07S110 | S110 / S110 / S110 | 200 · Send · Stars · — | S110 / S110 / S110 | 200 · Send · Stars · — |
| T07S111 | S111 / S111 / S111 | 200 · Send · Stars · Comments + mark | S111 / S111 / S111 | 200 · Send · Stars · Comments + mark |

## Coverage by case and independent run

W1 is W above. Every row refers to its planned scope only. W3 counts direct repeats, without carrying forward W2 credit. Blocked means the separate non-owner fixture was unavailable. The owner setup case ends on the return to the still-populated form before activating any host. T07 is a controlled browser sweep. The visitor permission observations do not constitute a separate participant or a test of every send, nor do they include a real remote receiver. T01 covers the named entry and return. A focus failure on successful return is charged to that entry and the corresponding successful delivery.

| Case | W1 | W2 | W3 |
| --- | --- | --- | --- |
| T01L1 | Finding D367 | Passed | Passed |
| T01L2 | Finding D367 | Passed | Passed |
| T01P1 | Passed | Passed | Untested |
| T01P2 | Passed | Passed | Untested |
| T02C | Passed | Passed | Untested |
| T02D | Passed | Passed | Untested |
| T02S | Passed | Passed | Untested |
| T03 | Finding D295 | Finding D295 | Untested |
| T04 | Finding D295 | Passed | Passed |
| T05 | Finding D293 D366 D367 | Passed | Passed |
| T06 | Finding D294 D367 | Passed | Passed |
| T070000 | Untested | Passed | Passed |
| T070001 | Untested | Passed | Passed |
| T070010 | Untested | Passed | Passed |
| T070011 | Untested | Passed | Passed |
| T070100 | Untested | Passed | Passed |
| T070101 | Untested | Passed | Passed |
| T070110 | Untested | Passed | Passed |
| T070111 | Untested | Passed | Passed |
| T07F000 | Untested | Passed | Passed |
| T07F001 | Untested | Passed | Passed |
| T07F010 | Untested | Passed | Passed |
| T07F011 | Untested | Passed | Passed |
| T07F100 | Untested | Passed | Passed |
| T07F101 | Untested | Passed | Passed |
| T07F110 | Untested | Passed | Passed |
| T07F111 | Untested | Passed | Passed |
| T07S000 | Untested | Passed | Passed |
| T07S001 | Untested | Passed | Passed |
| T07S010 | Untested | Passed | Passed |
| T07S011 | Untested | Passed | Passed |
| T07S100 | Untested | Passed | Passed |
| T07S101 | Untested | Passed | Passed |
| T07S110 | Untested | Passed | Passed |
| T07S111 | Untested | Passed | Passed |
| T08a | Finding D296 | Passed | Untested |
| T08b | Finding D297 | Finding D297 | Untested |
| T09 | Finding D298 | Finding D297 | Untested |
| T10O | Passed | Passed | Untested |
| T10U | Blocked | Blocked | Passed |
| T11 | Untested | Finding D370 | Untested |
| T12 | Finding D364 | Passed | Untested |

- W1 checked 16/42, 6 passed, 10 finding, 1 blocked, 25 untested, 0 inapplicable.
- W2 checked 41/42, 37 passed, 4 finding, 1 blocked, 0 untested, 0 inapplicable.
- W3 checked 30/42, 30 passed, 0 finding, 0 blocked, 12 untested, 0 inapplicable.

Ten distinct issues intersect the W1–W3 T cases, D293–D298, D364, D366, D367 and D370. Some affect multiple cases. W2 and W3 give agent evidence for the fixes to D293, D294, D296, D298, D364, D366 and D367. D295, D297 and D370 needed the targeted build shown below. The narrow visitor supplement later added D375. The larger application inventory, Android and human approval are separate. No support for Windows, alternate desktop browsers, enlarged text, screen readers or every scroll position can be inferred from these W runs. The separate viewer layout audit is supplementary.

## Supplemental visitor checks on W3

The layout suite ran against the integrated local site via `node tools/ux-audit/visitor.js`. An initial dependency path expected Chromium shell 1228, which was absent. The matching installed Playwright 1.64.1 with shell 1248 ran all 30 cases successfully. The suite supplies local synthetic visitor data, aborts non-local requests, checks first-paint image edges and hit targets, overflow of the photo path and competing primary actions, and opens a photo. Opening was checked with pointer or simulated tap. These are control measurements on Linux. I visually checked six resulting screens, German dark 360, German light 844, English light 1024, plus German light 390 in delivery, grid and 200% selection. The dark 360 portrait showed all four edges above the action bar. At 844 the photo and the start of the instructions were side by side. With 200% text at 390 the photo was still fully visible with the last lines of the sender information below the fold. A real device and a 200% test of the entire confirmation flow remain separate.

| Controlled visitor profile, selection | German light | German dark | English light | English dark |
| --- | --- | --- | --- | --- |
| 360 × 640 | Passed | Passed | Passed | Passed |
| 390 × 844 | Passed | Passed | Passed | Passed |
| 844 × 390 | Passed | Passed | Passed | Passed |
| 1024 × 768 | Passed | Passed | Passed | Passed |
| 1440 × 900 | Passed | Passed | Passed | Passed |

| Controlled visitor profile, German light | Show only | Delivery | Feedback | Grid | Selection at 200% |
| --- | --- | --- | --- | --- | --- |
| 390 × 844 | Passed | Passed | Passed | Passed | Passed |
| 1440 × 900 | Passed | Passed | Passed | Passed | Passed |

I separately tested two new cases through the running interface in Preview. W3 owner, local-only, two photos, visitor comments and selection, no downloads or stars, 30 days, a 79-character studio name. A separate local visitor profile could not read projects (401). I switched that profile to German and resized to 360 × 640 at 16 px. The input was still pointer and keyboard. Both tabs were closed afterwards.

- **V1, Finding D375.** I expected a usable first image, keyboard return after opening and a clear way out of empty filters. The first 336 × 252 photo at x 12 and y 128 opened without scrolling. F and Escape kept focus in the viewer. Escape again restored Foto 1 öffnen with a visible ring. I chose Ausgewählt 0, switched with Tab and Enter to Mit Kommentaren 0, then Tab and Enter to Filter zurücksetzen. The empty view provided an explicit way back. After clearing, both photo actions returned. Focus landed on the document body. The next Tab skipped all filters and Auswählen and reached Foto 1 öffnen. I repeated directly from Ausgewählt 0 and found focus on the document body after 600 ms. D281's visible return exists, but KEY-13 still requires the keyboard return. Move focus to Alle 2 after clearing both filters and guard both cases with a keyboard assertion.
- **V2, Finding D375.** I expected one chosen photo to reach the named local test gallery, with the warning that a sent selection cannot be changed. I used the empty circle, entered a synthetic visitor name and pressed Enter. Focus returned to the checked circle. Auswahl senden was fully legible and enabled. I read the recipient in the confirmation. The complete name wrapped across the title and body, no horizontal overflow at 360 px. The dialog was 535 px high and the two footer buttons were 44 px high. The warning was explicit. Escape restored Auswahl senden. Enter and four Tabs led through Close, the optional empty note, Abbrechen and 1 Foto senden. Enter submitted one choice to the synthetic local owner. The success sheet reported one on 30 December 2026 and had visible focus. Tab twice and Enter on Fertig returned to the page and the persistent sent status. Focus was on the document body with no visible target, the next Tab on Alle 2. D283's legible action and recipient were verified. When the submitter is gone, focus the visible sent status on close and guard the return (DLG-7, KEY-1). No external recipient was involved.

## Integrated recheck of the four remaining findings

W4 is the 10:11 combined build index-BySbUMfY, against revision `7446d48b4`. Same desktop profile as W. V4 is a new unprivileged visitor to the newly built site in a separate private tab, German 360 × 640, light, 16 px, pointer and keyboard. The local synthetic test data was separate from W3. This independent agent rechecked the four repairs on 30 December 2026. A hosted gallery, billing and external communication were excluded. The connected state, storage and traffic replies, and refused writes were simulated locally. The successful gallery creations, the persisted records, downloads and visitor selection used the running local server. The failed writes never reached a real host.

| Case × profile | Result | Observation and return | Repairs |
| --- | --- | --- | --- |
| T03 × W4 | Passed | Full size returned after off and on locally, in edit and after both hosted warnings. No movement in the measured rows | D295, D297 |
| T04 × W4 | Passed | Count 1 returned after off and on. Stars stayed in place. Comments remained independent | D295 |
| T08a × W4 | Passed | Delayed list response did not move the question or title | D296 |
| T08b × W4 | Passed | Ordinary, low-space only, daily-limit only, combined and stale replies left the selection and stars rows in place. Both ways out of the details preserved the form | D297 |
| T09 × W4 | Passed | I could check the audience, duration, greeting, four abilities and warning from the long form before sending. Discard returned to Share and print | D298, D297, D364 |
| T11 × W4 | Passed | I could see and retry the simulated failure. One local gallery was ready, with the intended file and permissions in the visitor and in edit | D370, D366, D367 |
| T11edit × W4 | Passed | Two rejected saves at scroll zero retained my note and permission changes. I chose to discard the draft | D370, D364 |
| T11add × W4 | Passed | The intended existing destination and one-photo scope survived both refusals. Escape restored Share gallery | D370 |
| T11publish × W4 | Passed | The simulated refusal still required the explicitly named publication action to retry. I cancelled | D370 |
| V1 × V4 | Passed | Clearing either empty filter restored visible focus to Alle 2. Escape twice after hiding controls restored Foto 1 öffnen | D375 |
| V2 × V4 | Passed | A new selection of one photo went to the local test gallery. Closing Fertig restored visible focus to the persistent receipt | D375 |

For these targeted cases only, 11/11 checked, 11 passed, zero finding, blocked, untested, stale or inapplicable. These new runs do not upgrade untested or blocked W1–W3 pairs.

### Retry and edit steps

1. Library → Select → first photo → Share gallery → Deliver finished photos. I set a unique title, then Only on this computer and 30 days. At the end I twice changed the download permission. Full size returned. I enabled selection, tabbed to the count and typed 1, cycled selection, then left it off. I expected a single JPEG download without selection, stars or comments. At scroll 497, with Link access visible, I clicked Create link. The controlled first local request was refused after 1.1 s with HTTP 503. The alert was in view and had focus at y 752. Two Tabs reached Cancel then Try again at y 815. No successful submission had yet been sent.
2. Enter on Try again made one actual local creation. The first list read showed rendering 0 of 1, then ready 1 of 1 with no error. A separate local visitor, denied project access with 401, saw one photo, the 29 January 2027 expiry and Download photo. The JPEG response read in memory was HTTP 200, 18,281 bytes, 640 × 480. The visitor had no controls to submit selections or feedback. I closed the visitor tab. The owner success screen's Put on the internet opened a confirmation naming the test address, the link change and full-size download. I specifically blocked the publish endpoint with a synthetic HTTP 503 after 650 ms. The alert gained focus at y 521. Tab reached Cancel then Put on the internet at y 584, still explicitly named. I did not retry publication. Escape returned to Gallery created, then Escape to Share gallery.
3. I changed the mark to the second photo, reopened Share 1 photo, tabbed to Gallery, and chose my local title. The dialog said this gallery only opened on this computer. Add to the gallery was refused locally after 650 ms. The alert gained focus at y 498. Tab twice to Try again and Enter produced a second controlled refusal in the same position with the same destination and photo count. Escape returned to Share gallery. The real gallery had not been modified.
4. Shared galleries → Actions for the test title → Down twice → Enter opened Change gallery. I checked the one persisted row, with the original single photo, Full size, 29 January expiry, local scope and no extra permissions. I repeated both switches at the middle and end of the form. I entered 1 in the count, hid it and restored it. At scroll zero I added a 113-character note and pressed Save. A synthetic HTTP 503 after 660 ms appeared visibly at y 752 above Try again at y 815. Focus went directly to the alert. Two Tabs and Enter produced the same refusal and preserved all 113 characters, the selection and Full size. Escape brought up Unsaved changes. Escape again restored focus to the alert with a visible ring. I deliberately discarded with Escape, three Tabs and Enter. Focus returned to the gallery actions button.

### Delay and layout steps

1. I opened the populated project with one mark. Share and print → End → Enter offered and opened Share 54 photos. From a cold list I delayed only the galleries response by 1.6 s, measured 1.807 s including the request. The first question and title were at 204 and 546 at scroll zero from the first observed frame to the settled form. The dialog had focus.
2. I started a fresh project load and a connected-host presentation with creation blocked. I opened the same command and moved to the end of the form while the normal estimate was pending. After the 4.5-second delay I saw Space needed: 95.4 MB. I enabled downloads, chose Full size and saw Not enough space. The details gave a 4.66 GB need against 954 MB available. Escape returned to the same button. With a second estimate I switched to screens and back to full, and saw Daily download limit. The details now warned about a 2.79 GB download and 2 GB daily limit. I changed sizes rapidly from screens to full to screens, with the full-size response delayed by 2.1 s. The previous warning did not replace the 95.4 MB estimate for screens when that late response arrived.
3. I used the fixture to supply a 111-character title, 13-character studio name, 139-character message and disposable test password. I selected Full size, selection, stars and comments with location marks. At the top the purpose was Custom permissions. Gallery details showed the message asking visitors to rate and comment. Link access showed Internet for anyone with the link and the required password for 30 days. Visitor permissions allowed full downloads and all three feedback capabilities. Low space · daily limit appeared in the footer opposite Create link. The details showed both separate explanations in full. Back to the gallery restored button focus at scroll 936. Escape also restored focus and scroll at 0 and 468. The same field lengths and permissions survived each return. Switching off downloads, re-enabling, changing to screens and back to full kept the settings and targets stable. I left via Escape, three Tabs and Discard changes. Focus returned to Share and print. No internet link was created.

The following records are CSS y coordinates at 1440 × 900. On all rows the body began at y 102, the dialog height was 852 and the main action y 815. Each tuple lists download, selection, stars, comments. Content coordinates equal viewport y plus scroll minus 102. Visible toggles were measured before the pointer press, on following frames including the checked-state change, after responses, and in reverse. The pointer was held on each trigger while measuring the change. No change in the listed positions or scroll was observed across those frames. Out-of-view coordinates describe why the upper positions could not be clicked. No action at an unreachable position was counted.

| Form | Scroll | Viewport y | Content y | Pointer and focus |
| --- | --- | --- | --- | --- |
| Local creation | 0, 452 | 1374, 1490, 1592, 1652 at top and 922, 1038, 1140, 1200 at half | 1272, 1388, 1490, 1550 | Both triggers below view |
| Local creation | 904 | 470, 586, 688, 748 | 1272, 1388, 1490, 1550 | Switched both at x 419 and y 480 or 596. Target stayed under pointer and held focus |
| Edit | 0 | 822, 938, 1040, 1100 | 720, 836, 938, 998 | Both triggers below view |
| Edit | 176 | 646, 762, 864, 924 | 720, 836, 938, 998 | Switched both at x 419 and y 656 or 772. The stars row stayed below view |
| Edit | 352 | 470, 586, 688, 748 | 720, 836, 938, 998 | Switched both at x 419 and y 480 or 596. Hit target and focus retained |
| Simulated host | 0, 468 | 1374, 1522, 1624, 1684 at top and 906, 1054, 1156, 1216 at half | 1272, 1420, 1522, 1582 | Triggers below view. Warning button visible at y 815 |
| Simulated host | 936 | 438, 586, 688, 748 | 1272, 1420, 1522, 1582 | At x 419 and y 448 the download switch kept pointer and focus. Screens and Full size at y 483 retained focus on the last chosen size. Warning button at y 815 throughout |

### Visitor focus recheck

I created a fresh local two-photo gallery from the Library with the same permissions, 79-character studio name and language as V1/V2. I opened the first visible photo, used F and Escape, then Escape again. The original Open photo 1 button regained visible focus at y 128. For Ausgewählt 0 I used two Tabs, then Enter on Filter zurücksetzen. Focus visibly returned to Alle 2 at y 19. For Mit Kommentaren 0 I used one Tab from the filter and Enter on the same return action. The same visible focus was restored. The next Tab reached Ausgewählt 0. I marked the first photo by its circle, entered a synthetic name, confirmed and opened Auswahl senden. The recipient and explicit action fit in 360 CSS px with no horizontal scrolling. Escape returned to Auswahl senden at y 588. Enter, four Tabs, then Enter submitted the one chosen photo to the local test owner. I used Tab twice and Enter on Fertig. I saw the focus ring on the persistent receipt at y 592, height 40. It reported one photo and said no further action was necessary. I restored the local visitor language setting, closed the visitor, and Escape returned to Share gallery in the owner tab. Both tabs were closed at the end of the checks.

## Reconciliation and limits

A local check matched the 42 distinct IDs in each earlier plan to each of the three run columns, plus all 11 distinct W4 and V4 pairs to the last run. T cases in W1–W3 give 87/126 checked, 73 passed, 14 finding, two blocked, 37 untested. The W3 narrow-visitor supplement adds two checked cases with findings. The targeted recheck adds 11 passed. That is 100/139 checked across historical application runs, 84 passed, 16 finding, two blocked, 37 untested, zero stale or inapplicable at the time of each run. These figures count the same tasks at different revisions. They do not measure unique current coverage or count distinct issues. Eleven distinct issues were involved. The 30 scripted first-view checks are separate. No claim is made that every application case was repeated on the final revision. The narrow desktop cases did not exercise the Android keyboard or hardware Back. Visitor links were never sent outside the synthetic local server. A full test across all profiles, real remote delivery and a human review of inventory, evidence and approvals remain outside this attachment.
