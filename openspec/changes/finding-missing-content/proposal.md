## Why

People cannot tell whether their work is gone when the last visible project is archived, every person is hidden or a search returns nothing. At large text sizes the way back can be outside the reachable area. With a keyboard the disappearing button can take focus with it.

## What Changes

- Give the design system a decision guide and working examples of how a list becomes visible again.
- Distinguish an empty collection from hidden entries, a filtered view and an unfinished request. Explain the scope of the next action.
- Reuse the same result message in photos and projects, keep its controls reachable and return focus when a filter disappears.
- Show a retry in progress and allow one request at a time.

## Impact

The gallery uses local examples. The app keeps the existing data, permissions, search behaviour and server API. The affected requirements live in appearance, adaptive layout, photo browsing, project archive and recognition.
