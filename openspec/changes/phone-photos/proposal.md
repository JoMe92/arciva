## Why

The app for Android backs up the photos of a phone, but only as one stream into the library, with one switch for mobile data. A phone also holds much that is no photograph: screenshots, photographed documents, notes, pictures from messengers. In the library they stand between the photos of a camera, fill the storage, and nothing helps to sort them out.

Arciva should replace the photo backup of a phone, and do more than it: say where each photo comes from, keep the library clean, and help to delete what nobody needs.

## What Changes

- **Rules for the backup.** A rule says which albums of the phone go into which project, and whether mobile data may be used. There can be several rules, for example "Camera → Phone photos, Wi-Fi only" and "Album Wedding → project Wedding, also with mobile data".
- **State of the backup.** A page of its own shows for each rule what is backed up, what waits and why, and when the last photo arrived. Space on the phone is freed there.
- **Saving data on the way.** On mobile data the app sends changes and asks for lists, but loads no pictures unless the user asks or has allowed an amount per month. Photos that are on the server only stay visible as blurred tiles, with what it costs to load them.
- **A local library.** The phone itself knows its photos, projects and changes. So photos can be rated, edited and put into projects before their backup, and the changes follow the photo to the server.
- **Without a server.** The first page offers to use Arciva on this phone only: timeline, ratings, edits, projects and exports of the photos of the phone, with no account. A server can be connected later.
- **Origin "Phone".** Every photo that the backup sends from the gallery of a phone is marked. The mark is shown on the photo, and the library, smart albums, projects and the search can hide these photos or show only them.
- **Kinds.** Photos of a phone are sorted into photo, screenshot, document, note and received picture. Rules and a model on the server do that, without sending anything. With the AI functions and the consent of the user, the AI can also set or correct the kind.
- **Suggested deletions.** With the AI functions, phone photos are judged strictly: would the owner miss this in a year? What is not worth keeping gets a suggested X with a reason. Nothing is deleted by itself.
- **Sort out.** One view lists the suggestions and the kinds with the space they take. A user moves them to the trash in a few steps, or keeps them.
- **Also from the phone.** What was deleted for good in Arciva can be deleted from the phone as well, if the user asks for it.

## Order

Every part is of use without the ones after it.

1. Origin and filter
2. Rules for the backup, with project and network
3. State of the backup
4. The local library: work with photos of the phone before their backup
5. The app without a server, and a server later
6. On the way: saving data, tiles without a picture
7. Kinds without the AI
8. Suggested deletions and the view to sort out
9. Delete from the phone what was deleted in Arciva

## Impact

- New capability: `phone-photos`
- New decision record: the local library of the app, which changes [ADR-0012](../../../docs/architecture/adrs/ADR-0012-mobile-app.md)
- Changed capabilities: `mobile-app` (still a change), `ai-photos`, `photo-library`, `photo-import`
- New columns: `assets.source`, `assets.edits_pending`, `assets.keep`, `assets.kind`, `assets.kind_by`, `assets.placeholder`, `photo_analyses.discard`
- New fields of the upload: source, the ID from the phone, its stars, flag and label, and that edits follow. Lists of photos carry a placeholder
- New part of the interface: the local library below `frontend/src/shared/api/`, and a plugin of the app that keeps its rows in SQLite
- Affected code: `backup/` and `phone/` of the app for Android, `OfflineServer`, `BackupSettings.tsx`, uploads, filters of the library, analysis of photos, suggestions
- The iPhone app has the same backup and gets the same rules afterwards

## Limits

- Documents and screenshots can show passwords, accounts and chats. They are only sent to the AI if the user has allowed it for phone photos, apart from the AI functions for other photos.
- Without a server there is no search, no RAW development, no AI and no recognition. The app says so where these would be.
- Without a server, the edits exist on the phone only, until the user saves them as a file or connects a server.
- Without the AI functions there are kinds, but no suggested deletions. Without the AI, documents and notes need the recognition of things.
- Stars and edits need a project, as everywhere in Arciva. A rule without a project only backs up.
- Changes are sent while the app is open. Until then they are on the phone, and stars travel with the upload.
- A suggestion can be wrong. So nothing is deleted without the user, the trash keeps what was moved there, and "Keep" ends a suggestion for good.
- Photos of the phone that are also in the backup of Google stay there. Arciva cannot delete anything in the account of Google.

| Document | Content |
| --- | --- |
| [design.md](design.md) | What exists, the concept part by part, data, decisions, what is still open |
| [research.md](research.md) | Ways to work without a server, what others do, sources |
| [tasks.md](tasks.md) | Order of work |
