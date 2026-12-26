## Why

The app for Android backs up the photos of a phone, but only as one stream into the library, with one switch for mobile data. A phone also holds much that is no photograph: screenshots, photographed documents, notes, pictures from messengers. In the library they stand between the photos of a camera, fill the storage, and nothing helps to sort them out.

Arciva should replace the photo backup of a phone, and do more than it: say where each photo comes from, keep the library clean, and help to delete what nobody needs.

## What Changes

- **Rules for the backup.** A rule says which albums of the phone go into which project, and whether mobile data may be used. There can be several rules, for example "Camera → Phone photos, Wi-Fi only" and "Album Wedding → project Wedding, also with mobile data".
- **State of the backup.** A page of its own shows for each rule what is backed up, what waits and why, and when the last photo arrived. Space on the phone is freed there.
- **Saving data on the way.** On mobile data the app sends changes and asks for lists, but loads no pictures unless the user asks or has allowed an amount per month. Photos that are on the server only stay visible as blurred tiles, with what it costs to load them.
- **Work before the backup.** Photos that are only on the phone can be rated, edited and put into projects. The changes follow the photo to the server.
- **Origin "Phone".** Every photo that the backup sends from the gallery of a phone is marked. The mark is shown on the photo, and the library, smart albums, projects and the search can hide these photos or show only them.
- **Kinds.** Photos of a phone are sorted into photo, screenshot, document, note and received picture. Rules and a model on the server do that, without sending anything.
- **Suggested deletions.** With the AI functions, phone photos are judged strictly: would the owner miss this in a year? What is not worth keeping gets a suggested X with a reason. Nothing is deleted by itself.
- **Sort out.** One view lists the suggestions and the kinds with the space they take. A user moves them to the trash in a few steps, or keeps them.
- **Also from the phone.** What was moved to the trash in Arciva can be deleted from the phone as well, if the user asks for it.

## Order

Every part is of use without the ones after it.

1. Origin and filter
2. Rules for the backup, with project and network
3. State of the backup
4. On the way: saving data, tiles without a picture, edits before the backup
5. Kinds without the AI
6. Suggested deletions and the view to sort out
7. Delete from the phone what was deleted in Arciva

## Impact

- New capability: `phone-photos`
- Changed capabilities: `mobile-app` (still a change), `ai-photos`, `photo-library`, `photo-import`
- New columns: `assets.origin`, `assets.kind`, `assets.kind_by`, `assets.placeholder`, `photo_analyses.discard`
- New fields of the upload: origin, album and the ID from the phone. Lists of photos carry a placeholder
- Affected code: `backup/` and `phone/` of the app for Android, `OfflineServer`, `BackupSettings.tsx`, uploads, filters of the library, analysis of photos, suggestions
- The iPhone app has the same backup and gets the same rules afterwards

## Limits

- Documents and screenshots can show passwords, accounts and chats. They are only sent to the AI if the user has allowed it for phone photos, apart from the AI functions for other photos.
- Without the AI functions there are kinds, but no suggested deletions, except for copies of the same shot.
- A suggestion can be wrong. So nothing is deleted without the user, the trash keeps what was moved there, and "Keep" ends a suggestion for good.
- Photos of the phone that are also in the backup of Google stay there. Arciva cannot delete anything in the account of Google.

| Document | Content |
| --- | --- |
| [design.md](design.md) | What exists, decisions, data, protocol, open questions |
| [tasks.md](tasks.md) | Order of work |
