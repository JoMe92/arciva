# Findings

What did not fit in the interface, which rule it breaks, and what keeps it from coming back. [How to enter something](README.md#when-you-find-something)

- **Weight:** *high* – somebody cannot go on, loses something, or is misled. *Medium* – costs time or trust. *Low* – looks untidy.
- **Guard:** the test that fails when it comes back. "Eye" means that only a person can see it.
- An entry stays when it is repaired, and moves to the second table. Its number is never used again.

## Open

| No. | Weight | What | Rule |
| --- | --- | --- | --- |
| D26 | Medium | A shared gallery does not say who shares it, and the open photo has no buttons for the next one | [Feedback](patterns.md#feedback) |
| D27 | Medium | The menu ⋮ of an open photo on a phone has 20 entries | [Menu](components.md#menu): about 12 |
| D29 | Medium | What is chosen among segments looks different in settings (filled), in a bar (sand) and in tabs (white) | [Segments](components.md#segments) |
| D30 | Medium | An open photo looks different in the library (black, own buttons) and in a project (gray, panels) | [Photos](patterns.md#photos) |
| D31 | Medium | "Analyze 729 photos from before" does not say how long it takes and how much of the plan it uses | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) |
| D32 | Low | An import on a phone ends without a word: the number in the header only disappears | [Feedback](patterns.md#feedback) |
| D33 | Low | "Comparing your photos…" shows no progress | [Progress](components.md#progress) |
| D34 | Low | With a suggestion of the AI, the stars on a phone are 32 px wide, and the bar gets a second row | [Distances](foundations.md#distances) |
| D36 | Low | Beside the assistant, a project of 1440 px has four columns, and the grid only two photos side by side | [Layout](patterns.md#layout) |
| D38 | Low | Outlines of fields and the track of the slider have a contrast of 1.4. A darker line would change the look everywhere, so this is undecided | [Colours](foundations.md#colours) |
| D40 | Low | Fields with 8 and 14 px radius in several dialogs | [Fields](components.md#fields) |
| D41 | Low | Tags are built by hand in `ProjectFields.tsx`, switches in `OverflowMenu.tsx` and `NetworkSettings.tsx`, `CountBadge` twice | [Components](components.md) |
| D42 | Low | Older colours with a value behind the comma, buttons from single classes, levels as numbers | [Limits](#limits) |
| D43 | Low | In the app for Android, a download that fails shows the alert of the system (`downloads.ts`) | [Feedback](patterns.md#feedback) |

## Repaired

| No. | Weight | What it was | Rule | Guard |
| --- | --- | --- | --- | --- |
| D1 | High | A request to the assistant only appeared when the server had answered, and stayed in the field after an error | [Sending and saving](patterns.md#sending-and-saving) | `agent.test.tsx` |
| D2 | High | Without a connection, dialogs, notices and the chat said "Failed to fetch" | [Sending and saving](patterns.md#sending-and-saving) | `send.test.ts`, `rules.test.ts` |
| D3 | High | Nobody learned that a client had sent a selection | [Feedback](patterns.md#feedback) | `AppNav.test.tsx` |
| D4 | High | With the assistant, the header of the library was wider than the window, and "Log out" was out of reach | [Navigation](components.md#navigation) | Eye |
| D5 | High | Map, collages, galleries, trash and others did not show where they are, and had no way back | [Layout](patterns.md#layout) | `AppNav.test.tsx` |
| D6 | High | The first start asked for the other app, and "Skip" was the only way to begin without one | [Components](components.md#button) | `Switch.test.tsx` |
| D7 | Medium | Titles of pages in two sizes, and every page with its own width and edges | [Layout](patterns.md#layout) | `rules.test.ts` |
| D8 | Medium | Moving to the trash lost the selection when it failed | [Sending and saving](patterns.md#sending-and-saving) | `Library.test.tsx` |
| D9 | Medium | Failures looked like success, and left after 6 seconds | [Notice](components.md#notice) | `NoticeBar.test.tsx` |
| D10 | Medium | In the film strip, the open photo was at the edge, so nobody saw what comes next | [Photos](patterns.md#photos) | Eye |
| D11 | Medium | Beside the assistant, the name of the project was cut to one letter | [Header](components.md#header) | Eye |
| D12 | Medium | Progress in green and grey, a blue cross and black arrows, as the browser draws them | [What browsers draw](foundations.md#what-browsers-draw) | `rules.test.ts` |
| D13 | Medium | The settings only said where photos go for the AI while it was off | [Suggestions of the AI](patterns.md#suggestions-of-the-ai) | Eye |
| D14 | Low | Round buttons of 36 and 44 px in the same header | [Button](components.md#button) | Eye |
| D15 | Low | "Filters" with and without an icon, in three weights | [Button](components.md#button) | Eye |
| D16 | Low | Buttons of dialogs were thinner than all others, the log in button was black, buttons of the edit panel had corners of 4 and 12 px | [Button](components.md#button) | `rules.test.ts` |
| D17 | Low | Texts with 10 px | [Text](foundations.md#text) | `rules.test.ts` |
| D18 | Low | "Batch" and "3 images selected" | [Wording](patterns.md#wording) | `rules.test.ts` |
| D19 | Low | `window.alert` when logging out fails | [Feedback](patterns.md#feedback) | `rules.test.ts` |
| D20 | Low | Focus ring in `--focus-ring`, too pale in the light theme | [Colours](foundations.md#colours) | `rules.test.ts` |
| D21 | Low | After "Turn frame", the format was still called 5:4 | [Wording](patterns.md#wording) | `cropUtils.test.ts` |
| D22 | Medium | How the photos of a project are sorted was hidden in the filters | [Layout](patterns.md#layout) | `photoFinder.test.tsx` |
| D23 | Medium | Settings of a project were lost without "Save" | [Sending and saving](patterns.md#sending-and-saving) | `ProjectSettingsDialog.test.tsx` |
| D24 | Low | Collages had another title on a phone than on a desktop, and the page for switching had two | [Layout](patterns.md#layout) | `rules.test.ts` |
| D25 | High | The settings were one page of 12 sections, 2,800 px long, and mixed what is for the user with what is for the whole server | [Dialogs](patterns.md#dialogs) | `GeneralSettingsDialog.test.tsx` |
| D28 | Medium | Selected photos in the library: 12 actions of the same weight in a row, some without a verb ("Left") | [Action bar](components.md#action-bar) | `Library.test.tsx` |
| D35 | Low | Cropping had no format for posts and stories: 4:5 and 9:16 only appeared after "5:4" and "Turn frame" | [Wording](patterns.md#wording) | `cropUtils.test.ts` |
| D37 | Low | An address that does not exist led to the projects without a word | [Feedback](patterns.md#feedback) | `NotFound.test.tsx` |
| D39 | Medium | White on `--success` had a contrast of 2.7, on badges and the button for picks | [Colours](foundations.md#colours) | `designSystem.test.ts` |
| D44 | Low | On touch screens, the track of a slider ended in points | [Fields](components.md#fields) | Eye |
| D45 | High | Without a connection, "Sending…" and "Saving…" stayed, and nobody heard that nothing was sent | [Sending and saving](patterns.md#sending-and-saving) | `queryClient.test.tsx` |
| D75 | High | Main and second buttons were put together by hand in 14 files, each with its own height and size of text: the assistant, switching from another app, similar photos, cropping, looks, the settings of a project | [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D76 | High | News above the page had a filled button beside the main action of the page: "That was me", "Yes, once a day", "Load it" | [News above the page](components.md#news-above-the-page) | `buttonsAndDialogs.test.ts` |
| D77 | High | Deleting a gallery and freeing space on the phone were filled main buttons, "Move to trash" was filled, and versions, looks, music and people were deleted with a filled red button outside of a footer | [Deleting and undoing](patterns.md#deleting-and-undoing) | `buttonsAndDialogs.test.ts` |
| D78 | Medium | "Reset filters", "Clear all" and "Clear" for the same step, and "Reset" in cropping, as a box, an underlined text and a pill | [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D79 | Low | The menu of a computer or storage was called "More for …", that of a colour profile "Actions for …", and "Remove…" had no icon | [Menu](components.md#menu) | `buttonsAndDialogs.test.ts` |
| D80 | High | Dialogs that save themselves ended with "Close", and "Done" was filled in one dialog, outlined in the next and built by hand in a third | [Dialog](components.md#dialog) | `ModalShell.test.tsx`, `buttonsAndDialogs.test.ts` |
| D81 | Medium | The "×" of every dialog was built by hand, and so were the round buttons of the assistant, the comparison and the video | [Button](components.md#button) | `buttonsAndDialogs.test.ts` |
| D82 | Low | "Delete" stood left of "Keep" or "Keep it", "Cancel" and "Done" did the same in two dialogs, and "Only look" did what "×" does | [Dialog](components.md#dialog) | `DeleteQuestion.test.tsx`, `buttonsAndDialogs.test.ts` |
| D83 | Low | Going back from a view of the whole screen was built four times, and a photo of a shared gallery had "Close" where all others have the arrow | [Dialog](components.md#dialog) | `buttonsAndDialogs.test.ts` |

## Limits

`rules.test.ts` counts what older code still does and new code must not. A number may only become smaller: whoever repairs some of them lowers it in the test, in the same pull request. What has the number 0 is done, and stays that way.
