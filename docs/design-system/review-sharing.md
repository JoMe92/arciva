# Reviewing a shared gallery

Use this example to plan a review from **Share gallery** to the visitor opening the link and the owner checking the saved settings. Before starting, enter each case and its required [review profiles](reviewing.md#where-to-look) in the [report](review-report.md). Record a result for each run, including any you could not complete.

Use synthetic photos, a test project, an existing gallery, a server owner, a second account without owner rights and a separate visitor session. Run the test server both with and without a gallery host. Keep publication inside the test environment. Leave passwords, keys and private links out of the evidence.

## Independent task

Give someone who did not build the feature this goal without explaining the controls.

> Show a client one photo for 30 days. Let her download it at full size. She should be unable to send a selection or write comments. Check what she can do before creating the link. Then open the link as the client and check your prediction.

Pause before **Create link**. Ask what the person expects and which words or marks they relied on. Record any detours or mistakes, especially if the person trusts a preset after changing a permission. Turn reproducible problems into cases.

## Required cases

The [gallery specification](../../openspec/specs/shared-galleries/spec.md#requirement-purpose-first) defines the presets and allows changes to each option. Use the [design rules](rules.md) to judge how clearly the interface shows the result.

| Case | What to do | What to check and record | Rules |
| --- | --- | --- | --- |
| T01 | Start from both Library and a project. Select one photo, then several in a separate run. Choose **New gallery**. | Compare the command, dialog title and count with the photos actually shared. With [one of 23 shown photos selected in a project](../../openspec/specs/adaptive-layout/spec.md#requirement-entries-say-how-many-photos-they-take), the command says **Share gallery of 23 photos** once all have loaded. | SEL-9, KEY-12 |
| T02 | Check the default of 30 days with downloads off. Start fresh for each of the three presets, then try changing individual options. | **Only show photos** grants no extra permissions. **A client selects photos** enables selection and comments, with downloads off. **Deliver finished photos** enables full-size downloads, with selection off. Each option can still be changed. | FORM-17, FORM-18 |
| T03 | Scroll to the bottom. Turn on **Offer a download button**, choose **Full size**, then turn downloads off and on again. | Measure the checkbox and the next independent permission. Both stay in place. The size has no effect while downloads are off and returns to **Full size** when turned on again. | LAY-17, FORM-18 |
| T04 | Turn on **Let visitors choose photos**, enter a number and scroll to the bottom. Turn selection off and on again. | The checkbox stays under the pointer when turned off. The number no longer applies and reappears when selection is back on. Visitors can choose more than the requested number. | LAY-17, FORM-18 |
| T05 | Start with **Only show photos**. Allow only full-size downloads. Scroll back up, ask what visitors can do, then create the test link. | No description of the current permissions promises that downloads are off. Compare the answer with the request, the settings after reopening and the actions available to the visitor. | FORM-17, KEY-12 |
| T06 | With comments off, turn selection on and off. Repeat after explicitly allowing comments. Then change both permissions manually in both orders. | Check for unexpected permission to comment or mark places. Can the person tell whether their explicit choice still applies? Record any mismatch between the visible decision and visitor access separately. | P5, FORM-17 |
| T07 | Try all [permission combinations](#permission-combinations). Switch presets and restore the original combination by hand. | The form, main action, submitted values, saved settings and visitor experience agree. Explain any unreachable combination. | FORM-17, KEY-12 |
| T08a | Open the dialog and delay only the list of existing galleries. | The first question and title field stay in place when the selector appears. | FB-4, LAY-17 |
| T08b | Delay only the storage estimate. Try a normal estimate and each [storage or traffic warning](../../openspec/specs/gallery-host/spec.md#requirement-storage-and-traffic). Change download size while a response is pending. | The photo selection row stays in place. Applicable warnings appear before publication. A late reply for the previous size never replaces the current estimate. | FB-4, LAY-17, FB-8 |
| T09 | Fill the form with a long title, a personal message, a test password and all permissions. Trigger a storage warning. Then read only the title, group headings, selected values and actions. | Can the reviewer explain who gets access, for how long, what message visitors see and what each permission allows? The main action is clear and all actions remain reachable. | LAY-15, DLG-1, BTN-1, LIST-3 |
| T10 | Switch between a link limited to this computer and one others can open. With no host connected, enter setup as the server owner and return. Repeat as the second account. | [Who can open the link](../../openspec/specs/shared-galleries/spec.md#requirement-who-can-open-it) is clear before creation. Inputs survive the return. The second account cannot set up a host and sees who can. | FORM-18, DLG-4, KEY-12 |
| T11 | Make saving fail, retry and open the resulting link in the visitor session. Reopen the gallery for editing and repeat T03 and T04 there. | The error explains how to continue. Inputs survive the failure. The retry produces a single link and the edit form shows the permissions the visitor has. | SAVE-3, FB-7, LAY-17 |
| T12 | Use the keyboard throughout. Show and hide dependent fields, close with Escape and reopen. Repeat on touch with the on-screen keyboard open. | Focus stays visible, skips hidden fields and returns to the opener on close. The dialog keeps substantial input or asks before discarding it. | KEY-1, KEY-3, DLG-4, DLG-7 |

## Permission combinations

For T07, count what the visitor can do. Downloads have three outcomes (off, **For screens**, **Full size**). For each, try all eight ways to turn selection, stars and comments on or off. That gives **3 × 2 × 2 × 2 = 24 outcomes**. A remembered size with downloads off adds no outcome. Comments include marking places.

Give each outcome its own case ID and record it against each required profile. Check allowed and denied actions in the visitor session. Distinguish [choosing photos to download](../../openspec/specs/shared-galleries/spec.md#requirement-downloads-for-visitors) from sending a selection to the owner. If the run ends at a simulated submission, record the missing checks for saved settings and visitor access in the report.

## Measuring movement

For T03, T04, T08a and T08b, start at 1440 × 900 and 390 × 844, then cover the remaining required profiles. When the control is reachable, repeat at the top, middle and end of the scroll area. Position it before each trial. Keep the pointer still and let the application handle any scrolling during the measurement.

For T03 and T04 track the checkbox and the next independent permission. For T08a track the first question and title field. For T08b track the photo selection and stars rows. Measure the same edge of each target in CSS pixels relative to both the viewport and the scrollable content. Record the dialog height and **Create link** position separately. Use a sequence of frames to catch temporary movement as the layout settles.

| Case × profile | When | First target y | Second target y | Scroll offset | Dialog height | Main action y | Target under original pointer | Focus and active permissions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| … | Before the change | | | | | | | |
| … | Immediately after | | | | | | | |
| … | After the last response | | | | | | | |
| … | After reversing the change | | | | | | | |

**Earlier measurement.** An isolated test of `a6df1c6be` used the German interface at 1440 × 900. At the bottom of the form, turning selection off moved its checkbox from y = 490 to y = 588. The footer stayed in place. Measuring only the dialog height would have missed the 98 px jump. Repeat the measurement on the revision under review.

Track the [observed issues](findings.md#sharing-a-gallery) separately. Use the linked cases as acceptance criteria and rerun them on the integrated revision.
