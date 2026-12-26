## Why

A photographer works in a project with 100 photos and wants to show 30 of them to a client. The client should open a web page, look, choose, rate, comment, mark something on a photo and download. Nothing has to be installed, and no account is needed.

[Shared galleries](../../specs/shared-galleries/spec.md) do a part of this. Three things are missing:

- **The 30 photos have no place in the project.** A gallery is a frozen copy in a list of the library. Its photos cannot be changed, and the project does not show it.
- **The client often cannot open the link.** With Tailscale or the desktop application, no address exists that a stranger can reach. With a public address, the whole application answers on it.
- **It is hardly a conversation.** There is one selection for everybody and one note per photo. The photographer cannot answer.

## What Changes

- **Galleries belong to the project.** A gallery starts as a draft. Photos are added and removed like in a project, with the ratings and edits they have there. It becomes public only when the user publishes it.
- **A gallery host.** A small separate program with a public address. Arciva sends it the finished copies of published galleries and nothing else. It serves the visitors alone, also while the server at home is off. **All connections start at home. No port is opened there.**
- **Feedback for each visitor.** A visitor gives a name once, and then chooses, rates, comments and marks places on a photo. The photographer sees it on the photos in the project and answers there.
- **Rounds.** After retouching, "Update" sends the changed photos. The link stays, and comments stay with their photo and know its version.
- **Downloads.** Off, size of the web, or full size. Single photos, or all of them as a ZIP.
- **A page with a face.** Title, text, cover, name and logo of the photographer, links to imprint and privacy notice.
- **Embedding.** A separate link shows the gallery in other websites, for looking only.
- **The end deletes.** Today the copies stay on the disk after the end.

## Order

Every part is of use without the ones after it.

1. Galleries in the project
2. The gallery host
3. Feedback: visitors, stars, comments, marks, answers
4. Downloads in full size, ZIP, watermark
5. The page and embedding
6. Notices and rounds

## Impact

- New capability: `gallery-host`. Changed: `shared-galleries`
- New mode of the program: `arciva gallery-host`, as a small image of its own without decoders, models and ExifTool
- New package `backend/share/`, used by the gallery host and by the server itself, and a second, small entry of the frontend for visitors
- New tables: `gallery_photos`, `gallery_visitors`, `gallery_marks`, `gallery_comments`, `gallery_hosts`. `galleries.photos` and `gallery_choices` are moved into them
- New decision record: galleries on a host of their own
- Existing links keep working

## Limits

- Somebody has to run the gallery host: a small rented server for about 6 € a month, or a similar service. Arciva offers no central one.
- Whoever controls the gallery host sees the photos, comments and names on it. It does not see the library.
- If the gallery host cannot be reached, deleting a gallery takes effect there later. Arciva says so until it is confirmed.
- What a client has downloaded or photographed from the screen cannot be taken back. A password and a watermark do not change that.
- No sale of prints, no payment, no accounts for clients, no uploads by clients, no videos.

| Document | Content |
| --- | --- |
| [design.md](design.md) | What exists, architecture, data, protocol, interface, open questions |
| [security.md](security.md) | What can be attacked, measures, privacy and law |
| [research.md](research.md) | Ways, providers, other products, sources, what was not checked |
| [tasks.md](tasks.md) | Order of work |
