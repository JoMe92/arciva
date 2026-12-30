# Client feedback on photos in Arciva

[Deutsch · Konzept mit sechs Beispielfotos und Quellen](konzept.md)

## Why

A photographer needs to find a photo they gave five stars, a client gave one, and that same client marked for retouching. The project already shows open requests. Its summary loses the link between a rating and the person who made a mark. A second client giving five stars can also hide the first rating on the gallery tile.

## What Changes

- Surface new ratings alongside comments and submitted selections in Arciva. Give the open project a way into the relevant galleries. Keep seen galleries and completed requests separate.
- Compare saved project stars with exact visitor ratings. Combine a gallery, a visitor, a selection, a comment, a marked place and its status. Every client condition must hold for one visitor on one numbered photo in one gallery.
- Show the reason for the match in the existing grid and inspector. Keep replies, marked places and completion next to the photo. Offer the same review in a gallery shared without a project.
- Extend the same rules to the complete library and smart albums in a second step. Name the project whose personal rating is being compared.

## Impact

This extends [client galleries](../client-galleries/proposal.md), particularly feedback and notices. It needs no new visitor account, public link, rating history or mail service. Existing project marks, exports and the usual [AI-aware star filter](../../specs/ai-photos/spec.md#requirement-filter-by-stars) keep their meaning.

| Proposed addition | First delivery |
| --- | --- |
| [Shared galleries](specs/shared-galleries/spec.md) | Notices, gallery review and navigation |
| [Project photo list](specs/project-photo-list/spec.md) | Combined filters and the matching comment in the editor |
| [Photo library](specs/photo-library/spec.md) | Second step, server-side search and saved filters |

This is a proposal. [Design](design.md) covers the data and interaction. [Tasks](tasks.md) lists the implementation and release checks. The current specifications and application are unchanged.
