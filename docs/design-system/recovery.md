# Finding missing content

“I was looking at these photos a moment ago. Where did they go?” Someone who asks this needs to know **what is missing, what is still there and what the next action will change**. A count of zero answers none of those questions.

Start with the evidence available to this view. The library, an album, a project and the archive can all show different parts of the same work. Keep the current place in the heading or navigation.

## Decide what to show

Read from the top. A missing response cannot establish that the collection is empty. Check for saved content before replacing a whole view.

| Evidence | What the person sees | What happens next |
| --- | --- | --- |
| The first answer is pending | A loading message or placeholders sized like the expected items | The content replaces them in place. If the network is unavailable, explain that loading resumes by itself (FB-18). |
| A request failed | The affected area names what failed and offers **Try again** (FB-16). If rows are already available, keep them usable and show the error beside the missing part. | Retry only that request. Show **Trying again…** for its duration. Keep the current source, criteria and work. |
| A later page failed (FB-21) | Keep the loaded rows, the current position and the visible selection. Explain what is missing at the end of the list. | Stop automatic paging. **Try again** requests the failed page once with the same filters and cursor. Ignore an old response after the source changes. |
| Some project photos have arrived and none match yet | **No matches so far** and an explanation that more photos are coming (FB-20) | Keep the filters. Replace the message with the first match, or update it when the last photos arrive. |
| A search or filter excludes every item | **No matches**, the collection searched and **Clear filters**. Keep the active criteria visible (FORM-10). | Remove a single criterion or clear this view. Offer **Search by meaning** only when a completed word search can be tried that way. |
| Entries exist but all are hidden | **All entries are hidden** and **Show hidden** (FB-19) | Show them here while this page is open. Mark the hidden entries even when their photos are visible. |
| All projects are archived | **All projects are in the archive** and **Go to the archive** (FB-19) | Open the archive. Bringing a project back takes a separate, explicit **Unarchive** action. |
| The source has answered, there are no entries and no criteria explain it | A brief purpose and a first step the account can take (FB-12) | For example, import photos into an empty library. Omit the controls for searching an empty collection. |

A failure **to save** needs a different response. Keep the unsaved work and follow [sending and saving](patterns.md#sending-and-saving). Reloading the list could lose what the person just typed.

## Keep the way back in reach

- **While typing**, keep focus in the search field. Announce the result as a status. Put actions outside that status so the reader hears the change once and can reach the actions separately.
- **After removing a filter**, focus its next neighbour, or the previous one at the end. When the strip disappears, return to **Filters**. This also applies to the shortcut in landscape and the button in the result. A phone keyboard should open only when the person wants to type (KEY-13).
- **After a toggle**, keep the control mounted with the same name and expose its pressed state. Use a link for a change of destination, such as **Go to the archive**. See [hidden and archived items](screens.md#hidden-and-archived-items).
- **With little room**, centre the message in the available space. If the controls and the message need more height, let the user scroll from the beginning of the message to the last action. Neither the title nor the action may sit behind navigation. Give the grid its own viewport when photos return (LAY-10).
- **With several ways to clear**, distinguish their scope. The strip offers **Clear all** for its criteria. **Clear filters** at the empty result is a deliberate second way to perform the same action (LAY-19). Neither changes the files, hidden flags or archive membership.

## Try both sides of the action

Open [Finding missing content](http://localhost:5173/design-system.html#recovery) in the [development gallery](README.md#seeing-it). Each situation uses local examples. Change the situation to start over. The two simulation buttons for a network reply and a restored connection stand in for external events. The app receives these events by itself.

| Try | Check the result |
| --- | --- |
| **Still loading** → **Finish loading** → **Clear filters** | The provisional message changes into a final one. Both sample photos return. **Restart example** lets you repeat it. |
| **Hidden** → **Show hidden** twice | The same button stays reachable, changes its pressed state and hides the sample again. |
| **Load failed** → **Try again** → **Simulate reply** | Only one attempt can be in flight. Its progress is visible until the reply replaces the error. |
| Compare **First visit**, **Offline** and **Filtered** | Only the first offers to add photos. Only the filtered view offers to clear criteria. |

Then check the real journey with a keyboard and with touch. Use a library with a known photo, search for a word that cannot match, clear the view and open that same photo. Repeat in projects and the archive. At 360 × 640 with 200 % text and at 844 × 390, scroll to the last control and activate it. At desktop size use Tab and Enter throughout. Check the focus after each disappearing button, the result count, the source and the actual items. See [the findings](findings.md#30-december-2026).

## What the review caught

On 30 December 2026 we followed these paths in the running web app, using synthetic data. Comparing the same tasks before and after the changes revealed three checks that a screenshot of a populated desktop list misses.

| What looked correct at first | What exposed the problem | What to verify next time |
| --- | --- | --- |
| The page fit the phone width. | At 360 × 640 with 200 % text the library action started at y = 833 px, inside a clipped area. The filter count and the German clear action were cut off. | Scroll inside the actual view and hit the centre of the button. Check the count separately. A page width check alone passed in both versions. |
| The right items returned after resetting the view. | After a keyboard reset in the library or removal of the last project filter, the document body had focus. | Verify the name of the focused control after the results arrive. It was **Filters** in both repaired flows. |
| A blank list had advice and a button. | A list containing only hidden people invited a first visit. A list containing only archived projects suggested making another project. | Seed known items, hide or archive them, then reach them again. Check that the view switch and the archive link preserve the saved state. |

These paths were checked with Chromium on Linux at desktop and phone sizes, and with WebKit at phone sizes. The mobile runs simulated touch and rotation. The large text measurements used Chromium. Hidden and archived states were supplied by changing test responses in the browser. The [automated gallery check](../../tools/ux-audit/README.md#development-gallery) exercises the examples separately. Physical phones, Windows and speech output need their own checks.
