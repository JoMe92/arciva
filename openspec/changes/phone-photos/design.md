# Photos of the phone

## In short

- A photo knows **where it comes from**. "Phone" is a property of the photo, not a keyword that a user could lose by editing texts. In the data it is called `source`, because `origin` already means original or export.
- A photo of a phone has a **kind**: photo, screenshot, document, note or received. Rules and the model of the search by the look find it on the server, and nothing leaves it. With the AI functions and the consent, the AI may also set or correct it.
- The AI adds a **suggested X**, as it already suggests stars and picks. It is strict for phone photos only, and only after the user has allowed the AI for them.
- The **backup has rules**: albums → project → network. Two background runs send the files: one on networks that are not metered, one for the rules that allow mobile data.
- On mobile data the app is **saving**: changes and lists cross the network, pictures only if the user asks. Photos without a picture on the phone stay visible as blurred tiles.
- The phone gets a **local library**: photos of the gallery, projects and changes, kept on the phone. With it, photos can be edited before their backup, and the app works **with no server at all**. A server can be connected later, and nothing is lost.
- **Stars and edits need a project**, as everywhere in Arciva. A rule without a project only backs up.
- **Changes are sent while the app is open.** Stars, flag and label travel with the upload of the photo, so a photo that arrives at night has them at once.
- **Nothing is dropped by time.** Changes of a photo that is gone from the gallery stay until the user removes them.
- All of it builds on what exists: checksums, uploads that continue, the log of the backup, the reject flag, the trash, known files, the filters of the library.

## What exists, and what it is used for

| Exists | Used for | What the check showed |
| --- | --- | --- |
| Backup with `WorkManager`, albums, `BackupLog` per file | Rules, state per file | A waiting run keeps the condition it was planned with. So two runs are needed |
| Card imports send into a project through the same `Sender` (`SourceFile.project`), and create a missing project with the ID from the phone | Project of a rule | `Sender` sends every file that has a project, whatever the server says about its checksum. Right for a card, wrong for a rule |
| `folder` in `UploadInitIn`, sent by the backup | Album, as a hint for the kind | |
| Flag `rejected`, shown as X | What a suggested deletion becomes | |
| Stars, flags, labels and edits | Work with photos of the phone | They belong to a photo in a project, not to a photo. The library has neither ratings nor an editor. A change for a photo without a project is answered with "gone", and the interface then drops it |
| Suggested stars and picks from `photo_analyses.score` | Pattern for the suggested X | |
| Model for the search by the look (`LOOK_MODEL`), turns words and pictures into vectors | Kinds without the AI | It belongs to the recognition of things, which is off at first. It runs after the photo waits for the AI, or never |
| Similar photos with "Keep the best" | Copies of the same shot | |
| Trash, and deleted files stay known | Deleted photos do not come back with the next backup | Only if a rule does not send like a card import |
| "Free up space" with a check of each checksum, which answers `trashed` or `deleted` | Delete from the phone | |
| Filters as JSON, also in smart albums | Filter by source and kind | The key `origin` is taken: it means original or export, and the server refuses other values. The map and the facets take no filters today. The list of a project is filtered in the browser |
| Lists that are read from indexes with all their columns ([ADR-0014](../../../docs/architecture/adrs/ADR-0014-lean-photo-list.md)) | The filter in large libraries | An index only for phone photos does not help "without phone photos" |
| IDs of photos | Changes before the backup | The server makes the ID today, and for a file the account already has, it answers with the photo that exists |
| Outbox of the interface for waiting changes | Changes before the backup | It is in the storage of the WebView, which is gone when the address changes. The system may also empty it (not confirmed, see [research.md](research.md#10-storage-of-a-webview-on-android)) |
| `OfflineServer`, which answers from the phone when there is no connection | Saving data | It only sees what the page reads: lists and pictures. Not uploads by hand, films or downloads |
| The app serves photos of the gallery, and the renderer of the interface edits and exports | Pictures of the local library | Only 64 to 2048 px, and whole files only for JPEG, PNG, WebP and GIF. HEIC needs a new address. Before Android 10 the system only gives a small picture of a photo |
| Everything in JSON ends in `send` in `shared/api/send.ts` | The local library | 7 calls of `fetch` are outside `shared/api/` and have to move |

## Source

`assets.source` is `phone`, `not-phone`, `unknown` or empty. Empty means that nobody has said. `unknown` means that nobody can tell any more, see "What the AI may see". `not-phone` is set by hand, and by the app for files that it knows to be of a camera. On the screen `phone` reads "From the phone". It is a column and not a keyword, because:

- filters over 300,000 photos need an index,
- keywords are written to files and exports, and a user can remove them,
- it has to stay true when texts are edited.

**The name.** `origin` is taken: it means original or export, in the filters, in smart albums and on the screen, and the server refuses other values. So the new property is called **`source`**, as the column and as the key of the filter. `origin` stays what it is.

**Who sets it.** The app says it with the start of each upload, so that the server never has to guess:

| File | `source` |
| --- | --- |
| From the gallery, by the backup | `phone` |
| From a memory card or drive, also if it was copied to the phone first | `not-phone` |
| From a folder `Camera` or `Screenshots` of a card or drive | `unknown`: a phone saves there, and cameras use other names |
| From a folder of the phone itself, which Android offers in the same list, or of another app such as a cloud | `unknown` |
| Picked by hand in the app | `unknown`: it can be a screenshot |
| Sent with the button for an import in the library or a project, inside the app | `unknown`, by the server: the page cannot tell where a file was |
| A picture that Arciva itself has saved on the phone | `unknown`: it can show a photo of the phone |
| Shared with Arciva by another app | `unknown` |

Copies of a card lie in `DCIM/Arciva` until they are sent. The app remembers for each of these folders whether every import into it came from a card or drive. Copies of an earlier version, which did not note it, are `unknown`. No released version has sent `not-phone` for any file, so nothing has to be corrected on servers.

A server that does not name `upload-sources` in its features refuses the last two values, so the app leaves them out there. Uploads of a computer or a browser say nothing, and stay without a source.

**An app that says nothing.** The app before version 0.53 backs up the gallery without a source. If the server took its photos for those of a camera, the AI would get them without being allowed to. So they become `unknown`. The server knows the app by the header `Sec-Arciva-Client`, which it sends since version 0.51.1, and before that by the name `Dalvik/…` that Android itself sends. The page inside the app has `ArcivaApp` in the name of its browser, on Android and on the iPhone.

**Photos that such an app has sent before the update.** Once, before the server or the worker can send the first photo, the server gives them the origin `unknown` as well. It only does so in accounts that have used the app for Android, for photos that came since there is an app with a backup, have no source yet and have a folder. The name of the folder does not matter: each app makes its own, such as `WhatsApp/Media/…` or `Documents/Scans`, and a list of them would never be complete. What the user has said stays, and so do photos from the drive of the user and copies of memory cards in `DCIM/Arciva`. The new app marks its photos by their checksum, which turns `unknown` into `phone`. It also does this for files of its gallery that it did not send itself, such as after it was installed again. For these, a photo without a source stays as it is, because a computer can have brought it first. With 100,000 photos on a Raspberry Pi 5, of which 60,000 are changed, this takes about 3 seconds, one time.

Limits of this, also for the notes of the release:

- Photos of such an app without a folder are not found, as nothing tells them from an upload of a browser.
- An account is not found if it has no login of the app any more, neither one that is open nor one in the list of what happened with the account.
- An app that somebody has built from the source code up to version 0.50 is not recognised if it calls itself something else.
- Photos that a computer has imported with their folder become `unknown` too, if they came since 24 December 2026 and the account has used the app. "Sort out" shows them, and the settings of the AI lead there. One step says "Not from the phone" for all.

For the first two, the user should update the app and open it once before choosing "Analyze … from before". Then the app marks them. This needs the app to remember what it has sent, so it must not be removed and installed again first.

**A file that is already there.** If the server has the file from a computer, the source stays as it is. The first arrival decides.

**Photos from before.** The app knows from its log what it has backed up. After the update it sends these once for each server, each with the ID of the photo and the checksum, and the server marks the photos. Marked are only entries of the log for which the phone itself began the upload, and whose file still exists outside the folder of card copies. A file that a computer brought first stays unmarked. The rest can be marked by hand. From now on the log keeps where a file came from.

**By hand.** A user can set or remove the source for selected photos. A removed source is stored as `not-phone`. Then neither the backup nor the marking of photos from before changes it again.

**Shown** as a small phone sign on the tile and as "From: Phone" in the details. The search finds these photos with "Handyfoto", "phone" and "Handy". The source is not written into files or exports.

**RAW and JPEG.** Phones with RAW make both files. Both get the source, as both come from the backup.

**Films** get the source as well.

**The archive of a project** carries source, kind, who set the kind and "keep", so that a restored project is not unmarked.

## Filter

The filters of the library get **From the phone**, with the key `source`: all, without phone photos, only phone photos. It can be combined with the filter `origin`. It counts everywhere the filters count: library, map, smart albums, the photos of a project, the search by words, meaning and look.

**Where it has to be built:** the filters of the library and of smart albums, the map and the facets (which take no filters today), the similar photos, the search by meaning and look before its candidates are limited, and the list of a project, which is filtered in the browser.

**Older servers.** The app sends the new key only to a server that says it knows it.

A filter that hides photos has to stay visible. The existing row above the photos names it ("Without phone photos") and removes it with one tap.

The library does not start without phone photos: a hidden default makes photos seem lost. The filter is one tap, each device remembers it, and a smart album "Without phone photos" keeps it.

**Indexes.** The lists are read from indexes that hold all their columns ([ADR-0014](../../../docs/architecture/adrs/ADR-0014-lean-photo-list.md)). An index only for phone photos does not help "without phone photos", the large case. So `source` and `kind` go into the indexes of the lists, under new names with the old ones replaced, and the rows that Rust builds grow by both. The placeholder of the blurred tile (see [On the way](#what-the-user-sees)) goes into the index of `assets` as well, because a column of the list that is missing in the index makes SQLite read the table again. That is about 40 bytes a photo.

## Rules for the backup

Today: `enabled`, `mobileData`, `albums`. New: a list of rules.

```
Rule
  id          made on the phone
  albums      IDs of albums of the phone; an album belongs to one rule
  project     ID of a project. Without one the rule only backs up, as today
  title       name of the project, in case the app has to create it
  mobileData  whether mobile data may be used
  from        files that came to the phone before are left out, or none
```

- The settings of today become the first rule, without a project. It backs up into the library as before.
- **A rule without a project only backs up.** Its photos can be looked at. To rate and edit them, the user gives the rule a project, and the app offers "Phone photos".
- **One project per rule.** Years are smart albums. A rule stays simple, and 30,000 photos in a project work.
- **From a project:** its menu on the phone gets "Photos of this phone", which makes or changes the rule of this project. A new project can get it when it is created.
- **A project that does not exist yet** is created by the backup with the ID from the phone, as card imports do it. It is created once: the rule remembers, for this server, that its project was created. After that, a project the server does not know was deleted by the user.
- **A project that was deleted:** the photos still go to the server, into the library, so the backup never stops. Their changes wait on the phone, the rule says so and asks for a project. They follow once the photo is in one.
- **`from`** lets a user start with today. Otherwise the first backup of a rule sends everything in its albums. It compares the time at which a file came to the phone, not the time it was taken. Otherwise a picture received today with an old date would be left out without a word. "This phone" counts what a rule leaves out.

**A rule is not an import that somebody asked for.** Today `Sender` sends every file that has a project, whatever the server says about its checksum. That is right for a memory card, and wrong for a rule: a photo in the trash would come back. For a rule:

- a new file is sent into the project,
- a file the server has is only put into the project, without its bytes,
- a file in the trash or a deleted one is not sent.

**A rule counts for all photos of its albums**, from `from` on, also for those the server already has. The log keeps the project of each file. A file whose rule names another project waits again and is only put into that project, with two short requests a file. Nothing is taken out of a project by a rule.

**Network.** Android cannot give one piece of work two conditions, and a waiting run keeps the condition it was planned with. So there are two runs:

- `backup` on networks that are not metered, for everything.
- `backup-mobile` on any network, only for files of rules with mobile data. It is planned again whenever such a file is added.
- "Metered" is not the same as mobile: a Wi-Fi network can be metered, and the rules follow what Android says. On the screen and in this text, "Wi-Fi" stands for a network that is not metered and "mobile data" for a metered one, as Android reports them.
- "Not metered" does not ask whether Android has found the internet there: a server at home can be reached without it. Then the server must be one that the app can recognise, by its certificate or its key. Everything else about the condition is that of Android, so a VPN counts as before. Before Android 9, the check cannot be left out.
- With a SIM card, Android usually leaves a Wi-Fi without internet for mobile data. The app does not hold on to the Wi-Fi, as that would concern all its requests, and only says what the user can do.
- If the network changes during a file, the upload stops at the next part and continues later. That exists.
- What rules send with mobile data is counted for the month (see [On the way](#on-the-way)).

**Long backups.** With the target Android 15, work in the foreground of the kind "data sync" may run 6 hours a day while the app is in the background. With 10 Mbit/s that is about 27 GB. Uploads already continue per file. The first backup of a rule, which the user starts and watches, runs as a transfer that the user started (Android 14 and later). The page says that a large first backup takes several days, or one evening with the app open.

**Other servers and accounts.** What a server has confirmed is kept per server and account, as the log of the backup already is: that a project was created, which photos have arrived, which were marked, and the answer about the AI. After a server is disconnected, rules and library stay and are "not connected". On another server the rules are shown again and start after the user has confirmed them.

**What the log cannot know.** The log is on the phone. After a new installation it is empty, and the server is asked by checksum. Photos in the trash or deleted for good stay away then as well. But the server does not remember that a photo was only taken out of a project, so a rule on a new phone puts it back there.

**The gallery is read while the backup runs.** With 50,000 photos that takes many seconds. The backup can be done with a file before its photo has a row, and it does not look at that file again. So the app looks for photos that count as only on the phone although the log knows their files, and asks the server about them: at the start and the end of each run, once after each start of the app, and whenever a reading of the gallery has changed rows. That also repairs what an earlier version or a break has left. The checksum is written only together with the answer, as a checksum without one means that the server has lost the file. Until then such a photo is shown twice. What was changed on the phone goes to the photo of the server.

**Pictures that Arciva saves on the phone** (`Pictures/Arciva` and `Movies/Arciva`) can be of any camera. If their album has a rule, they are backed up, but without `source`, like copies of cards. Otherwise "Without phone photos" would hide the export of a photo of a camera.

**A restart of the phone** keeps runs that are planned. A photo that was taken a few seconds before it may have no run yet. It is sent with the next new photo, when the app opens, or with the look at all albums every 6 hours.

**Permissions.** If the user allows only selected photos (Android 14 and later), the backup stays off, as today. In a store, the access to all photos has to be declared, and a gallery with a backup fits what Google allows.

**Imports by hand.** "From this device" in a project on the phone needs the open app today. It should use the same queue, with the network choice of the project. This is its own task (2.7), because the picker of Android gives other addresses than the gallery.

## State of the backup

The backup moves out of the settings to a page "This phone", reachable from the start page. Per rule:

- backed up, waiting, failed, and the size of what waits,
- why it waits: for Wi-Fi, because Android finds no internet in the Wi-Fi, for the server, for the permission, for another account, for the limit of the month, not connected,
- when the last photo arrived, and what is sent now,
- the photos that failed, with the reason and "Try again",
- what the rule leaves out because of `from`,
- that the rule has no project, or that its project was deleted and changes wait for one.

The page also says:

- how many changes wait,
- how many photos no rule covers,
- the photos that are gone from the gallery, and those that are "In the trash of Arciva" or "Deleted in Arciva" (see [The local library](#photos-that-are-gone-deleted-or-changed)),
- the files that are too large for the server,
- that a large first backup takes several days, or one evening with the app open.

`BackupLog` gets the time at which a file was done, its rule, its project and where it came from. The tiles in the library keep "On phone", and say "Waits for Wi-Fi" where that is the reason. Space is freed on the same page.

## The local library

Two wishes need the same thing: to edit a photo before its backup, and to use the app with no server at all. Both mean that the phone itself knows photos, projects and changes. So this is built once, as the **local library**, and the server becomes a place it synchronises with. [research.md](research.md) compares the ways to build it.

### What it is

- **Where it sits.** Everything the interface asks in JSON ends in one function, `send` in `shared/api/send.ts`. There the local library answers for what the phone has, as a server would. Outside `shared/api/` there are 7 calls of `fetch` to move first.
- **Its data** is a SQLite file of the app, not the storage of the WebView: photos with their ID, checksum and place in the gallery, projects, and stars, flags, labels and edits.
- **Photos stay in the gallery.** Nothing is copied or changed. An ID made on the phone points to the file. Edits are values, as everywhere in Arciva.
- **Pictures** never pass TypeScript: they are addresses in the page, which the app answers itself. Today the app serves photos of the gallery with 64 to 2048 px, and whole files only for JPEG, PNG, WebP and GIF. So the local library gives each photo addresses below `/_phone/`, in 256, 512, 1024 and 2048 px and as the decoded photo with a limit of pixels. Editing and export use the renderer of the interface, as kept projects do today.
- The interface asks once what the place it talks to can do, the same question it asks an older server. What is missing is hidden, not broken.

**What it answers** in the first step, as the meaning of "a photo of the phone can be edited": the user of the phone; projects (list, make with an ID, one, change); the photos of a project in its four orders, their order and their changes; putting photos into a project; stars, flags and labels; edits; one photo and its projects; the lists of the library and what changed in them; saved looks; versions of a photo; the settings that the workspace reads; and empty answers for profiles, lookup tables, suggestions, stacks and processing. These are about 30 of about 119 kinds of requests.

**Hidden in the first step:** "Auto", the analysis of film, zoom beyond the preview, selection of objects, fill, dust, turning, the export of the server, and developing RAW.

**Masks and retouching** with brush strokes, gradients, healing and cloning are part of the edit data on the phone. Object selections and patches refer to separate image files. The phone cannot keep those yet, so it only offers tools that work without them.

**With a server, lists are merged.** The server filters, sorts, pages and counts its photos. Photos of the phone appear in the timeline without filters and in their projects. Filters by stars, flag, label, type, date and origin are also applied to them by the local library. All other filters show photos of the server only, and the row of the filters says so. Without a server, the local library answers all lists alone.

**Films** are in the timeline and in projects, can be rated and flagged, and open in the gallery. They are not edited.

**Old phones.** Editing a photo of the phone needs Android 10 or later, because older versions only give a small picture of it.

### Stars and edits need a project

On the server, stars, flags, labels and edits do not belong to a photo. They belong to a photo in a project, and the library has neither ratings nor an editor. A change for a photo without a project is answered with "gone", and the interface then drops it. So:

- **To rate or edit a photo of the phone, it has to be in a project.** A rule with a project puts its photos there. The app without a server makes the project "Phone photos" for the camera, and the timeline opens a photo in the workspace of its project.
- A rule without a project only backs up. Its photos can be looked at, and the app offers to give the rule a project.
- The backup puts a photo into the project of its rule. Every other project that the photo has on the phone is a change: after the upload, the interface puts the photo into these projects as well. That also holds for a photo whose rule has no project and which the user put into a project by hand.
- The changes of the phone go to the photo in the project they were made in, also if the server has the file in other projects.
- If the rule changes before the photo is sent, photos with stars or edits stay in the project in which they were made, and go into the one of the new rule as well. The interface puts them there after the upload. Photos without changes follow the rule.
- If the project was deleted, the changes wait on the phone until the photo is in a project again (see [Rules for the backup](#rules-for-the-backup)). An answer "gone" never drops a change of the local library.

### Edit a photo before its backup

With a server, a photo of the phone is in the local library until the server has it:

- In a project it can be rated, flagged and edited at once. The changes are written to the phone at once and survive a restart.
- The upload brings the ID and the checksum, and the changes follow.
- If the server has the same file already, from a computer, there is one photo, and the changes are merged as for two devices.

**The ID of a photo.** The server makes the ID of a photo today, and for a file the account already has, it answers with the photo that exists. So the ID of the phone is a wish:

- The begin of an upload sends the ID of the phone. The answer always names the ID that counts.
- If it differs, the local library changes its rows, its projects and its waiting changes to the new ID in one step, and tells the interface, so that open lists and the editor follow.
- Starting again with the same ID gives the same upload and a new token. If an ID is taken, by another account or by a photo with other content, the server makes a new one and names it in the answer. So the phone has one case to handle, not two, and learns nothing about others.
- **The ID belongs to the content.** If another app changes the file in the gallery, its checksum is new: it gets a new row and a new ID. The old row keeps its state, and the app asks once whether the edits go over to the new picture. It asks only for photos that no server has and that have stars, edits or a project: if the server has the old picture, both stay as two photos. Where the new picture has stars or edits already, these count. One answer counts for all photos that are asked about.
- Several photos of the gallery with the same content become one photo on the server. On the phone their rows become one row with several places in the gallery, as soon as the checksum shows it and at the latest when the server names the ID. Their changes are merged as for two devices.

**One store for changes.** All waiting changes are kept in the SQLite file of the app, also those for photos of the server, per server and account. Today they are in the storage of the WebView, which is gone when the address changes. The system may also empty it, which is not confirmed (see [research.md](research.md#10-storage-of-a-webview-on-android)). The update carries the old ones over before anything else. "Free up space" and "delete from the phone" ask this one store, and leave every photo that has a waiting change.

**When changes are sent.**

- Each star, flag and label keeps the time at which it was set. So a new star does not make an old flag new as well, which would replace what another device has said meanwhile.
- Of a project, only the values that the user has changed on the phone are sent.
- Nothing is sent before the server has confirmed whose login it is.
- Changes that the server does not take wait, with the reason. They are tried again after the user has changed the photo, or at most once a minute while the backup changes something.
- Nobody sends changes while the app is closed. The background run sends files. Changes for a photo wait until its upload is complete, and the interface sends them when the app is open. Otherwise the protocol of changes would exist twice, in TypeScript and in Kotlin.
- So the original of a photo can arrive at night without its edits. To keep it safe until then, **the upload itself carries the marks of the phone**: stars, flag, label, and that edits follow. The server stores the marks at once. A photo whose edits follow gets no suggested X until they have arrived.
- Not in this change, but possible later, as a change of its own: *announced photos.* On mobile data the app sends what is small: checksum, name, date, a picture of 512 px and the changes, about 50 KB a photo. The server shows the photo as "Original still on the phone", on every device. Edits are safe before the original has moved. The original follows on Wi-Fi. `home-storage` knows such a state for originals that have not arrived at home. It is a new state on every device, so it waits.

### Photos that are gone, deleted or changed

- **Gone from the gallery.** The photo disappears from the timeline and from its projects. Its changes are never dropped because time has passed. They are dropped when the user removes the photo in Arciva, or confirms the list "Photos that are gone" on "This phone". So they are still there if the photo comes back, for example after a move between folders. While the permission is missing, a drive is absent or Android rebuilds its list of media, nothing counts as gone.
- **How a row finds its file again.** The ID that Android gives a photo can change: after a move to another drive, after Android has rebuilt its list, and always on another phone. So a row keeps the drive, this ID, folder, name, size, the time the photo was taken, and the checksum. A file is looked for by its ID, then by name, size and time, then by checksum. On a new phone, on which the saved file of the edits was read, only the checksum counts. A row gets its checksum at the latest with its first change, so that no edit is without one.
- **The date of a photo.** Android names none if the file has a date without a time zone that is more than a day from the date of the file, as with many cameras. After a copy from a card or another app, such a photo would count as taken at the time of the copy. So the app reads these dates itself: the first valid one of `DateTimeOriginal`, `DateTimeDigitized` and `DateTime`, as the clock of the phone. The server takes the clock of the camera as well, so the photo stays on its day after a connection. One case is different: before `DateTime`, the server also looks at the dates of the maker, XMP and IPTC. A photo with only `DateTime` and one of these, for example from an image editor, can get another day there.
  - The app reads the head of each such file once, in the background after a look at the gallery. It needs no network and makes no checksums. If the app ends, the next look goes on with the rest. A file that cannot be read keeps the date of the file and is not read again. If Android refuses a single file, it waits for the next look, and the others go on. Measured on a Redmi A3: about 43 files in a second, so 53,000 photos without a date take about 20 minutes, while the page reacts and the backup goes on.
  - The date of the gallery stays beside it (`photos.fileDate`). Only that one finds a file again and says whether rows of two libraries are the same photo, because the app may have read only one of them.
  - A date with a time zone comes from Android: a photo from a journey can be some hours off until the server has it. RAW files that Android cannot read, such as CR3, keep the date of the file.
  - **Films** are right on the phone, but not on the server. Phones write their time in UTC, and the server shows this as if it were the time on the clock (`QuickTime:CreateDate`). A film of half past midnight in summer is on the day before there. This will be solved on the server, see task 5.20.
  - An app from before version 2 of the tables cannot open them. Android does not install an older app over a newer one.
- **Deleted in Arciva before.** A photo of the phone whose file the account has in the trash or has deleted gets the state "In the trash of Arciva" or "Deleted in Arciva". It is counted on "This phone", keeps its changes, and has two actions: get it back, or remove its changes. A photo in the trash is restored there. One that was deleted is chosen under "Import photos" in a project, because the import by hand sends every file.
- **Changed by another app.** The file gets a new row and a new ID, see above.

### Without a server

The first page offers two ways: **"Use Arciva on this phone"** and "Connect with a server". The app starts with the camera album, and others can be added, as the backup does. Without a server, the interface has the address `https://arciva.invalid`, as before the choice of a server today. When a server is connected, it gets the address of the server: Android does not give an app the content of requests that change something, so the page has to send them itself ([ADR-0018](../../../docs/architecture/adrs/ADR-0018-local-library.md)). The storage of the WebView starts empty then. So nothing of the library may be in it, and settings of the interface such as light or dark are carried over.

| Works on the phone alone | Needs a server |
| --- | --- |
| Timeline of the chosen albums, with their films | Backup, other devices, the browser |
| Stars, flags and labels in a project, filters by them, by type and by date | Search by words, meaning and look |
| The edits of the renderer that the first step does not hide, saved looks, copy and paste of edits | Developing RAW files, camera profiles |
| Projects, made and filled on the phone | AI functions, recognition of people and things |
| Export as JPEG with up to 24 megapixels, share, save to the gallery | Merging to HDR and panoramas, making films, photo books |
| Memory cards, copied to the phone | Shared galleries |
| Lock of the app | Kinds and suggested deletions, except screenshots by their album |

- **No account.** The library belongs to the phone. The lock of the app protects it. The interface shows only the login without a user today, keeps no changes and imports nothing. So the local library answers as the user "this phone". On the side of the app, the pictures of the gallery, the list of its photos, the log, copies of memory cards and shared photos lose their tie to an account in the same way.
- **Arciva sends nothing from the phone** is a rule of the app, not only of the interface: without a server, the app lets no request out, also not to other addresses such as those of a map. A test on a device catches every request that wants to leave, and one of the interface opens each page and fails with the first question for a server.
- **Also the WebView by itself sends nothing.** Found while building: it asks a server of Google how to fill in the fields of each new form, past all rules for requests. No setting of the WebView prevents that. So without a server, also on the first page, the app gives it a proxy that is not there. It also lets the services of Google Play look up each address of the page (Safe Browsing), in the name of the app and past the proxy. That is off without a server: the page then only has files of the app. What an app cannot turn off are reports about a crash of the WebView, which Android sends to Google if the user has allowed that for the phone. No page is shown before the WebView has confirmed the proxy. If it does not, the app says so and shows nothing. A test on a device counts the bytes that the app sends.
- **Pages of a server** are not in the menus. Whoever has their address reads that the page needs a server.
- **RAW files** show the picture that the camera put inside them, and say that a server develops them. Tried on the Redmi A3 with Android 15 and eight free DNG files of phones (task 5.2):

  | Phone | What Android gives |
  | --- | --- |
  | iPhone 12 Pro (ProRAW), Galaxy S22 | The picture inside, in full size |
  | Pixel 8 Pro | The picture inside, 2,560 px |
  | Pixel 7 Pro | The picture inside, 1,280 px |
  | iPhone XS (app of another maker) | The picture inside, 852 px |
  | OnePlus 6, Redmi Note 8T, Galaxy S9+ | No picture inside: Android develops the file itself, in full size |

  All eight can be shown. The first picture of 1,024 px takes 0.3 to 3 s, later ones come from the store. Developed in full size, a file takes about 10 s on this slow phone. A small picture inside is not enough to judge sharpness, so the page says its size. Android forgets to turn a file if only the file itself says how, as with the Pixel 7 Pro, so the app turns RAW files itself. RAW files of cameras other than DNG, and older versions of Android, were not tried.
- **The project "Phone photos".** Stars and edits need a project. So the interface makes one for all photos whose rule names none, and one that nobody has touched does not count as work of the user when a server is connected. It is touched as soon as it has another name, a star or an edit, or a photo that the user has put there, also with a card. Its ID is `phone.project` in `facts`.
- **Memory cards** are always copied to the phone, into a project that the user names or into "Phone photos". The import counts as if the user had put the photos into the project by hand. So they stay in it after a login, but nothing sends them before a rule covers their album.
- **Photos that other apps share** belong to the phone, and no login gets them, not even one that follows. The page "Import" asks for the project as with a server. Only then is a photo saved in the gallery, byte for byte as it was shared, in the album `DCIM/Arciva/Shared`. If a file with the same checksum is in the gallery already, this one is used, whatever its album is. Exports go to another folder and never mix with them. What was not imported waits for a week, also while the phone is connected with a server. Before the first look at the whole gallery has ended, the photo waits for it, and the page says so. Later, only this photo and what has changed are looked at. On the Redmi A3 with 53,000 files: 29 seconds right after the permission, then 1 second instead of 18.
- **Removing a photo** from Arciva leaves it in the gallery, and this is the choice that the dialog suggests. The photo leaves the library and its projects. Arciva keeps its stars, edits and projects, and "This phone" can bring it back. No backup sends it after a login, until the user brings it back.
- **Taking a photo out of a project** leaves it in the library. No look at the gallery puts it back, although the rule of its album leads there, and neither does the backup of an account that takes the library over. Its stars, edits and versions in this project come back if the user undoes it or puts the photo there again.
- **Deleting a project** asks for its name, as with a server. Its photos stay in the library, and their stars, edits and versions in it are lost. The rules do not make it again, not even "Phone photos": new photos then belong to no project until the user chooses one. If the library had belonged to an account, nothing is deleted on its server. After the next login, the project is there again as the server has it.
- **Deleting a photo from the phone** is a second choice in the same dialog, and Android asks again. The file goes to the trash of Android, never past it. The dialog says that it may be the only copy, and names no number of days. If the photo is restored in the gallery app, it is in the library again with its stars and edits. This counts for photos that were visible in Arciva. One that the user had removed from Arciva before stays removed, whatever happens to its file, until the user brings it back in Arciva or shares it with Arciva again. "This phone" only counts and offers those whose file is in the gallery now. All files of a photo go together, or none. A file stays if Android does not know it as a photo, or if it is another one than the library has seen. Before Android 11 there is no trash, so the app does not offer this and names the gallery app.
- **The albums** are on "This phone". The first one is the camera, and adding another one does not take it away. An album that is removed brings no new photos, and those that are here stay.
- **Only selected photos allowed** (Android 14 and later): the app shows these, whatever their album is, and offers to select more or to allow all. New photos do not come by themselves then. If the user takes a permission away later, photos that are here keep their stars and edits, and none counts as gone. With a server, the backup needs all photos, as before.
- **The only copy of the edits is on the phone.** "This phone" says so, and offers to save them as a file. A notice says it at the first star or edit, and again a month after the last file or the last notice, if there is something new. A file that is read into a library without stars and edits counts as the last file.
- **The file** has projects, stars, flags, labels, edits, versions and saved looks, and names the photos by their checksum. Android asks where it goes.
  - It is not encrypted, and the page says that whoever has it can read the names of projects and photos. It has no email, no address of a server, no token and no place on the phone. It has no parts of pictures either: masks and patches that were found by a server are files there, and the edits only name them. The phone leaves such edits out when it reads a file.
  - A photo that nobody can read any more, and whose checksum is not known, is left out, and the app says how many.
- **A project that the server has deleted** is not in the file. If changes of its photos have never reached the server, they first go to another project of the photo, as before each sending. Without one, the project is in the file with only these photos, because "This phone" shows these changes as waiting, and the file is their only copy.
- **Reading a file** treats it as input from a stranger. It may have up to 64 MB, and everything in it is checked before the first row is written. If one value is wrong, nothing changes. Edits are checked for their form, so that no list stops the editor. A number that makes no sense counts there as not set, and the server refuses this photo alone: "This phone" says so, and the rest is sent. A time in the future counts as now, so it cannot win against later changes. Then the content is taken over as from another library of the phone, in one step:
  - The same photo is found by its checksum, whatever its name or album is. For photos that are not on the phone, the stars and edits wait until they come.
  - What is newer on the phone stays. Edits that are replaced stay as the version "Before reading a file". What was never set on one side comes from the other. Once there is an account, it is sent with the time of the side it comes from, so it replaces nothing that somebody has said later on the server.
  - The same file can be read twice, and changes nothing then.
  - A photo that was taken out of a project here stays out of it. A project that was deleted here comes back, because that is what the file is for.
  - A photo that was removed from Arciva on this phone stays removed, also if the library has broken since then and the file is read before the app has looked at the gallery. The file itself does not say which photos were removed, because nobody could tell whether that is newer than what the user has done here since then.
  - "Phone photos" of the file goes into the one of this phone.
- **No backup by Android.** The app has the backup of the system switched off, and it would take nothing above 25 MB. It stays off. The protection of edits without a server is "Save as a file".

### A server later

"Connect with a server" in the settings, at any time:

1. The user logs in. If something was made in the library of the phone, the app asks whose it becomes, see below.
2. The user sets the rules of the backup. Photos are sent with their IDs, projects are created with theirs, changes follow. Sending a project twice changes nothing, which the server already guarantees.
3. Until a photo has arrived, it is "On phone", as above. Nothing has to be done at once, and nothing is asked twice.

If a library cannot simply go over to the account, because the account has one already or it belongs to another server, its rows are copied. The app remembers this. It offers the same library again only if something in it is newer, and then copies only that, into the same projects. A mark that comes this way keeps the time at which it was set there.

**The question at the first login** is about a library that never had an account.

- It names the account, suggests neither answer, and sends nothing before one is given.
- **"Take over"**: the library belongs to this account from now on, with its rules, which wait until the backup is turned on. Nothing of it stays where the phone looks without an account, and no other account hears of it. If the library of the account is not empty, the rows are copied, and those of before are kept under a name that no login shows.
- **"Keep apart"**: nothing goes to the server, and nothing is deleted. The account is not asked again, and can still take the library over under "This phone". So can every other account, which sees there how many photos it has, and nothing else: it belongs to nobody yet, and whoever holds the phone can open it without an account. Without a server, it is there as before. From then on, these are two separate libraries: what was removed from one is not removed from the other, so the backup of the account may send such a photo.
- This is another case than a library that had an account and does not say which. That one is offered to nobody, see "Whose library it is".

A library without a server that has nothing but photos of the gallery is not offered: nobody has made anything in it. A photo that the user has removed from Arciva counts as something made. Otherwise the account would find it in the gallery, and the backup would send it. Up to version 0.54.0 the app could write such rows by mistake, as the page of a server lives on for a moment after the user has left it. The app now refuses what such a page still asks for.

**The change of the address**, in this order: first everything is in the SQLite file and confirmed, then the address of the server is saved, then the page is loaded again. If the app ends in between, the next start finds the old state or the new one, never half of both.

- **Settings of the interface** move along: every key in the storage of the page, except those that belong to an account and those that are caches. A new key has to be put in one of these groups, or a test fails.
- **Before the address changes**, every change that the page still has goes into the library. If that does not work, the app stays without a server and says so.
- **If the login fails**, its page leads back to this phone, with the library as it was. Only a successful login ties the library to the account.

Photos that no rule covers stay on the phone only, with their changes. The page "This phone" counts them.

**Whose library it is.** The library remembers the server, by its key, and the account it was connected with.

- Only the same account on the same server takes it over without a question.
- **After a change of the server**, the account has another ID, and two people with one phone may both move to the new server. So the library also remembers with which login it was used: a mark of the email, made with a secret that stays in the app. The email itself is not kept.
- With the same email on the other server, the app asks: start with an empty library, while the old one is kept apart and locked, or take over the photos with new IDs for photos and projects.
- **Projects that the other server has deleted** stay there, by the same rule as for a file: only photos with changes that never reached that server bring one along, if they are in no other project. All photos of the library come in any case. What was taken over before stays, also if that server deletes its project later.
- The answer is kept with the library in the app, not in the page. After "Begin empty", "This phone" still offers to take the old one over. The old library itself stays as it was in both cases.
- With another email, the app says nothing: no question, no number, no name of a server. "This phone" always has "Take over photos of another login…", which asks for the email of the other login. If there is nothing to take over for it, the answer is always the same, whether there is such a library or not. So nobody loses edits who uses another email on the new server, and nobody learns by chance of somebody else. It is no protection from a person who knows the email and has the unlocked phone: that person also sees the photos in its gallery.
- A library that does not say whose it is, is not offered.
- Another account on the same server starts with an empty library, and the old one is kept apart and locked. It sees no photo, project or change of it.

**Logging out** asks what happens with the library of the phone. The question says how many changes the server does not have yet.

- **"Keep locked"** is the first choice. Nobody sees the library until the same account logs in again, and the dialog says that this needs this server and this account. If the phone was used without a server before, its own library is there after the server is left, and nothing of the account is in it.
- **"Open on this phone"**: the app goes on without a server, with the same photos, projects and rules. Right before the logout, it reads the present projects, stars and edits of the photos in the gallery from the server, because the library only has what was changed before the server got a photo. If the server does not send them, nobody is logged out. Photos that were taken out of a project elsewhere are not in it any more, and a project that was deleted there is gone. What waits on the phone is newer than what the server says, also a change that was still on its way. It becomes a change of the photo on the phone, so that a later one replaces it. The edits of a photo that was turned on the server are turned back, because the file on the phone is as it was: the phone shows the photo as in the gallery. What is only on the server is not shown, and the dialog says so. The app remembers what the server has, so that the next login sends only what is new. The next login of the same account gets all of it back without a question, with the same IDs. If that fails, the library stays complete where it is, the account goes on without a library on this phone, and the next start tries it again. Rows that the app has made for the account meanwhile become one with those of the library. Other accounts hear nothing of it. Changes that wait for photos of the server stay with the account. The phone has room for one library without an account, so this is not possible if there is one that was kept apart.
- **"Remove from Arciva"** asks once more, and says how many changes are gone for good. It also removes the rules and the log of the backup of this account. The photos stay in the gallery, and nothing on the server changes.

What was kept of the server is removed in all cases, as today. If the login has only expired, nothing is asked and nothing changes. If the library cannot be changed after the end of the session, it stays locked, and the app says so. If the app only cannot leave the server, it says that the library comes back with the next login. If the app ends in the moment between the end of the session and the change, the library stays locked, also after "Remove from Arciva": nothing is deleted later, when nobody has asked for it. The same login shows it again, and the user can remove it then.

Only an Android app with a phone library asks this question. Other clients keep the library locked at logout.

## On the way

A phone is often on mobile data, and its user may not want to spend it. Today the app knows two states, connected and not. It needs a third.

### Three states of the connection

| State | When | What crosses the network |
| --- | --- | --- |
| **Full** | A network that is not metered | Everything |
| **Saving** | A metered network, and the user chose "Changes and lists", or the amount of the month is used up | Changes and lists. No pictures, unless the user asks for them. Originals only for rules of the backup with mobile data, or if the user asks |
| **None** | No network, or the server does not answer | Nothing. Exists |

Changes are stars, flags, edits and projects: a few kilobytes. Lists say which photos exist. Measured with a generated library of 300,000 photos: 0.08 KB a photo in a compressed page of `/assets`, and 0.03 KB in the compact list, which is 1 MB for 30,000 photos. Real names and dates are more different, so 0.1 to 0.2 KB a photo is a careful number for a page, and the placeholder adds about 0.03 KB. Both are cheap and keep devices in step, so Saving still sends and asks for them. The interface learns the state as it learns today that the connection is gone.

**Three places, not one.** `OfflineServer` only sees what the page reads: lists and pictures. So Saving is built in three places:

1. `OfflineServer` lets lists and changes through and holds back pictures. They are answered from the phone or with "not here".
2. The interface asks the app before it sends or loads something large itself, such as an upload by hand, a film, a download or the full size for zoom.
3. `Sender`, for the backup.

The user chooses in "This phone":

```
With mobile data
  ( ) Nothing
  (•) Changes and lists                    the start
  ( ) Also pictures, up to [ 500 MB ] a month
  ( ) Everything
Used this month: 120 MB of 500 MB
```

- **The start** is "Changes and lists", so that nobody is surprised by a bill. A limit for pictures is off until the user sets one, and then starts at 500 MB.
- **The counter.** The app counts its own bytes on metered networks as they go, pictures and uploads apart, and corrects them with the numbers of Android, which come hours late. The limit is checked before each part of a file. A file that is larger than what is left of the month is not started on a metered network, and waits with the reason "limit of the month". At the limit the app falls back to Saving and says so.
- **Choice and state.** The state follows from the network and the choice. On a metered network: with "Nothing" nothing crosses, also no changes and lists, as in None. With "Changes and lists" it is Saving. With an amount that is not used up, pictures are loaded as in Full. With "Everything" the network counts as Full. The backup follows its rules in every case.
- The "Data Saver" of Android counts as Saving, unless "Nothing" is chosen.
- **Rules of the backup with mobile data** (see above) are a choice of their own: their originals are sent on a metered network with every choice but "Nothing". They are counted for the month. If an amount is set and used up, they wait too, and the page says why.

### What the user sees

A photo is in one of these places, and its tile says which:

| Where | Tile | What works without data |
| --- | --- | --- |
| Only on the phone | Picture, sign "On phone" | What the local library can, see there |
| On both | Picture | Everything up to the picture that is on the phone |
| On the server, picture on the phone | Picture | Look, rate, edit with the preview |
| On the server, nothing on the phone | **Blurred colours and a cloud** | Rate, flag, move to a project or the trash |

**The blurred tile.** Each photo gets a tiny picture that is part of the list (`assets.placeholder`). It is a ThumbHash: about 25 bytes, under the MIT licence. The server makes it in Python with the smallest preview, and the interface shows it with the JavaScript code of its author. It keeps the shape and colours of the photo, so the timeline keeps its form, and nobody takes a grey field for a missing photo. The placeholder is only in the pages of `/assets`, not in the compact list of all photos. A tap offers "Load this photo", with its size.

**What is on the phone.** Only the app knows which pictures it has kept. It gets a call that answers, for a list of photos, which sizes are here, and an event when that changes. A photo "has a picture" if the smallest size is here, and its tile asks for exactly that one.

**A row above the photos** says what is missing and what it costs:

> 1,240 photos are on the server only. Pictures are not loaded with mobile data. **Load these 60 · about 3 MB** · **With a picture on this phone**

- "Load" takes the photos on the screen or the whole project, and names the megabytes before. They are an estimate from the usual sizes, and are shown with "about".
- "With a picture on this phone" is a filter: the photos that have a picture on this phone. The interface applies it with the answer of the app, not the server.
- The list of projects says "320 photos · 40 on this phone".
- For a while, mobile data can be allowed: "for 15 minutes" or "for this project". It still counts against the month.
- **Large files need a permission in the app, too.** The interface asks, and the app refuses what nobody has allowed. So a place that forgets to ask fails closed, not open. A test lists all addresses with files.
- **What began on Wi-Fi stays on Wi-Fi:** an upload by hand, the import of a card and a download wait when the network becomes metered, keep what they have, and go on later.
- **Films:** in Saving, a film of the server is only played after a tap that names its size.

### Which size for what

The server has these pictures of every photo. The sizes are the average of 243 free photos of many kinds (landscapes, people, buildings, things) with 3,000 px, made by the import of Arciva. Single photos differ much: 80 % are between half and 1.7 times the average. Photos of a phone in bad light have more noise, and are at the upper end.

| Picture | Long edge | About | Used for | 1,000 photos |
| --- | --- | --- | --- | --- |
| Placeholder | 32 px, blurred | 0.03 KB | Tile without a picture | 0.03 MB |
| Grid, small | 256 px | 11 KB | Grid in Saving, 4 and more columns | 11 MB |
| Grid | 512 px | 36 KB | Grid with 3 columns on a phone | 36 MB |
| Grid, large | 1024 px | 130 KB | Open photo in Saving, 1 or 2 columns | 130 MB |
| Preview | 2048 px | 460 KB | Open photo, zoom, editing | 460 MB |
| Original | all | 5 to 30 MB | Zoom beyond the preview, export in full size | 5 to 30 GB |

A phone screen is 1,080 to 1,344 px wide. So:

- **To browse, 512 px is enough**, 256 px with many columns. A month of 300 photos is 3 to 11 MB.
- **To judge and edit, 2048 px is right**, and is what the app edits with today. In Saving, an opened photo starts with 1024 px, which fills the screen, and loads 2048 px when the user zooms or edits and allows it.
- **Originals go over mobile data** only for a rule of the backup that allows it, or if the user asks. Edits are stored as values, not as pixels. The server applies them to the original, so a preview is enough to edit and nothing is lost in quality.
- **Photos of the phone need no data at all.** The app makes its own pictures from the file in the gallery.

"Keep on this phone" for a project stays the way to prepare a trip: 2048 px of everything, loaded on Wi-Fi. New beside it: **"Keep small"**, with 512 px only, for projects that are just looked at. It is about a thirteenth of the size.

### Nothing gets lost

| Danger | Protection |
| --- | --- |
| An original is deleted from the phone before the server has it | Exists: the server confirms each checksum right before. New: not while changes for it wait in the store of the app |
| Changes stay on the phone and the phone is lost | Stars, flag and label travel with the upload of the photo. Changes for photos of the server are sent while the app is open, on every network unless "Nothing" is chosen for mobile data. Edits of a photo of the phone follow its original, so until then they are only on the phone. "This phone" says how many wait |
| Two devices change the same photo | Exists: merged, the later one wins, the other one is kept as a version |
| The app is closed while changes wait | They are in the SQLite file of the app, and are sent when the app is opened the next time. "This phone" and the notification of the backup say that changes wait |
| The address of the server changes, or the system empties the storage of the WebView (not confirmed) | Waiting changes are not kept there any more |
| The app is removed while changes wait | Cannot be prevented. The page and the row above the photos say that something waits |
| A photo is gone from the gallery before its backup | Its changes stay until the user confirms the list "Photos that are gone". Nothing counts as gone while the permission is missing, a drive is absent or Android rebuilds its list |
| The file of the library breaks | It is put aside, and a new library begins. Stars and edits that no server has are only in the broken file. The photos that the user has removed are also in a list beside it (`library.db.removed`), written before the library says so. The app finds them again by name, size and time, so they stay removed and are not sent, and the user has to confirm nothing. If the list cannot be written, the photo is not removed. If the app ends between the list and the library, the list names too many photos and never too few, and the next change of a photo corrects it. If the list is missing or cannot be read, the library alone counts, and the next change of a photo writes the list again. Only if the library breaks before that, removed photos come back. Before an account is asked about the library without a server, the app finds the photos of the list in the gallery, so that the account hears of them. The list does not know which photos were only taken out of a project |
| The project of a rule was deleted | The photos go into the library, their changes wait, and "gone" drops none of them |
| A photo that was deleted in Arciva is still on the phone | A rule does not send it again. It keeps its changes and is counted on "This phone" |
| A photo arrives at night, without its edits, and looks dull | Its marks come with the upload, and it gets no suggested X until the edits have arrived |
| Pictures fill the phone | Exists: 2 GB for pictures that were shown, the oldest go first, 500 MB stay free. Kept projects are not removed |
| A list is old, because Saving asked nothing | Lists are asked for in Saving. With the choice "Nothing", the row says from when the list is |

## Kinds

`assets.kind` for photos with the source phone:

| Kind | What | How it is found without the AI |
| --- | --- | --- |
| `photo` | A photograph | The rest |
| `screenshot` | Picture of the screen, also a screen recording | Album or name "Screenshots", `Screenshot_…`, PNG with the size of a screen and no camera in the metadata |
| `document` | Paper, letter, receipt, slide, whiteboard | Model of the look |
| `note` | Shot to remember something for a short time: price tag, parking place, label, serial number | Model of the look |
| `received` | Picture from a messenger, a download, a meme | Album such as "WhatsApp Images", "Telegram", "Download", no camera in the metadata |

`assets.kind_by` says who found it: `rule`, `model`, `ai` or `user`. A later source replaces an earlier one in this order, and nothing replaces the user. Two exceptions: the picture of a letter on the screen is a screenshot, whatever the model sees in it. And of a received picture the model only says whether it is a document. Once it has looked, `kind_by` is `model`, also if the kind stays as it was. So the AI functions know which photos nobody has looked at yet.

A rule that finds nothing stores `photo`. So an empty kind means that nobody has looked, as with photos from before. The user can have these sorted with a button, and can also take back a change by hand: Arciva then finds the kind out again.

**Model of the look.** The recognition keeps a vector for each photo. The same model turns sentences into vectors. So "a photo of a printed document" and a few more sentences can be compared with each photo, on the server, for nothing. It tells them apart well enough (task 7.1). It was measured with 80 generated documents (letters, receipts, slides, whiteboards) and 80 generated notes (price tags, parking signs, labels, slips of paper), laid at an angle on parts of photos, with uneven light, blur and noise, and with 300 free photos. For each kind, the best of 5 to 10 sentences counts:

| Best kind must win by | Documents and notes found | Photos taken for one of them |
| --- | --- | --- |
| 0 | 99 % | 8 of 300 |
| 0.01 | 99 % | 2 of 300 |
| 0.02 | 97 % | 2 of 300 |
| 0.03 | 93 % | 0 of 300 |

Documents and notes were mixed up in 3 of 160 cases. So a photo gets the kind `document` or `note` if it wins against "photo" by 0.02, and the better one of the two counts. Generated pictures are easier than real ones, and the sentences name what was generated. So this is a kind that the user can change, and nothing is deleted because of it.

The vectors of the sentences are a file of 31 KB that comes with Arciva (`backend/app/data/kind_sentences.npz`, made by `tools/kind_sentences.py`). So the server does not load the model for words, about 280 MB, for this. A photo gets its kind in the moment in which its look is stored, also if a helper has looked at it.

**Without the AI, kinds need the recognition of things** for documents and notes. It is off at first. Without it and without the AI there are only screenshots and received pictures, by rule, and the app says what would add the rest.

**Films** have a kind by rule only. A screen recording is a screenshot.

**With the AI functions** and the consent for phone photos, the analysis answers the kind in the same request as description and stars. It costs no further request. This is the only way in which a kind is found outside the server.

Kinds are part of the filter `source`: `phone:screenshot` shows the screenshots of the phone. So they work wherever that filter works: library, map, smart albums, projects and every search. They are also words of the search ("Screenshot", "Dokument"). `no-screenshots-or-documents` hides both and keeps everything else, also the photos of a camera. This choice is remembered on the device. The interface does not remember a kind for the next start, as it does for "Without phone photos".

## Suggested deletions

The AI already says what a photo aims for and gives points. For phone photos it gets one more question: **would the owner miss this photo in a year?** It answers with a number from 0 to 100 and one reason of a fixed list:

| Reason | Example |
| --- | --- |
| `accident` | Pocket shot, black, finger, heavily blurred |
| `outdated` | Screenshot of a route, a code, a delivery state |
| `short-lived` | Parking place, shopping list, price tag |
| `no-content` | Meme, forwarded picture, advertisement |

The AI sees one photo at a time, so it cannot say that a photo is a copy of a better one. At first `copy` was a reason, too. Several shots of a scene are found by the similar photos instead, see "Sort out".

Stored in `photo_analyses.discard` (the number) and in `details` (reason and sentence). A photo gets a suggested X if the number is below 20 and the AI names a reason.

**How the limit was found** (task 8.2). On 26 December 2026, Claude Code with `claude-sonnet-5-6` and the prompt of Arciva judged 79 pictures. Whether each of them is to keep was written down before the first request.

| Pictures | Number | From 0 to 100 | Below 20, with a reason |
| --- | --- | --- | --- |
| To keep: free photos (CC0), 34 of them plain snapshots such as a meal, a room, a pet or a street | 48 | 30 to 85 | 0 |
| To keep: generated contract, receipt with a warranty, vaccination record | 3 | 75 to 85 | 0 |
| May go: generated screenshots, price tags, parking places, a shopping list, memes, an advertisement, black and very blurred pictures | 24 | 0 to 15, one of a finger 35 | 23 |
| May go: free photos (CC0) that are blurred or dark | 4 | 30 to 52 | 0 |

15 pictures near the limit were judged once more. The number moved by 5 at most, and by 1 or less for 11 of them. With 25 the result is the same, but the lowest photo to keep has 30. So 20 leaves twice the largest movement. No wrong X among 51 pictures still allows about 6 % in reality (95 % confidence). **Real phone photos were not measured.** How often the user chooses "Keep" shows later whether the limit fits them.

Rules:

- **Only for the source phone.** Photos of a camera are never suggested for deletion. A strict judge is right for snapshots, and wrong for work.
- **A suggestion is not a reject.** It looks different from the X of the user, as suggested stars do. Filters for rejected photos do not count it. It ends when the user rates, picks, rejects or keeps the photo.
- **Keep** is a decision of the user, so it belongs to the photo and not to the analysis: `assets.keep`. No analysis touches it, and it counts for both files of a RAW and JPEG pair.
- **Documents are treated with care.** A contract or a receipt looks dull and is important. A document only gets a suggestion with the reason `accident`. It is sorted by its kind instead, so that the user decides about all of them at once.
- **People.** A photo that shows a person the user has named is never suggested. If the recognition of people is off, a photo in which a person was found gets no suggested X, except for the reason `accident`.
- **Edits that follow.** A photo whose upload said that edits follow gets no suggested X until they have arrived. The server keeps this as a mark of the photo (`assets.edits_pending`), and clears it when the first edits for the photo arrive.
- **Without the AI functions there is no suggested X**, also none from before they were switched off. Copies of a shot are found by the similar photos, as today, on request. The view to sort out links there.
- **RAW and JPEG** have one suggestion, as they have one analysis. A person with a name, stars, a flag, "Keep" or edits on their way in one file count for all files of the shot, also if each was scanned for itself.
- **The assistant** can say why a photo has a suggestion, from the reason and the sentence that are stored.

### What the AI may see

Screenshots and documents show accounts, chats and codes. The AI functions were switched on for photos, not for these. So:

- **The consent is a setting of the account on the server**: no, yes, or yes without screenshots and documents. It is off at first.
- The phone only asks the question, once: at the first rule of a backup, or, after an update, if there is a rule and the AI is on but nobody has answered. The server knows whether there was an answer. Until then, it is "no". Closing the question means "no". If the answer to a "yes" got lost, the question only ends when a later answer has arrived. If the app is closed before, it sends "no" at its next start, unless the settings have saved something newer. Screenshots and documents are left out unless the user includes them.
- The server checks the setting in every place that sends photos to the AI, also "analyse all" and "judge again", and once more right before a photo is sent. The assistant in the chat only gets pictures that are allowed. It can still change the other ones and read what Arciva knows about them.
- Whoever takes back a part of the consent takes the photos out of the queue as well. Photos that are allowed from then on are only sent if the user asks for it, as with photos from before.
- All files of a shot show the same: RAW, JPEG and copies with the same name and time. If one of them is a screenshot or a document, no other one is sent either, also while that one is in the trash. If only one of them came from the phone, its kind must be known before the other one is sent. Until then, that one keeps its place in the queue.
- **A Pixel names the files of a shot differently**: `PXL_….RAW-01.COVER.jpg` and `PXL_….RAW-02.ORIGINAL.dng`, with `.MP` in between for a moving picture. Their name for this comparison ends before `.RAW-`. The check before sending compares the names each time, so it does not depend on whether the pairs in projects were matched already. Pairs in projects from before are matched once, in the worker, and only for files with such a name. Pairs that exist stay. Nobody can separate a pair, only show both files, so there is no choice of the user to lose. Stars go to the other file only if that one has none.
- **A JPEG file that is on its way.** If a file of the same name has arrived but was not read yet, its kind and time are not known. The RAW file waits for it. A file that failed, or an upload that was given up, holds up nothing.
- **What was deleted still counts.** Before a file is deleted for good, or a new date takes it away from its shot, the server notes in `assets.needs_consent` which answer it demanded: on the other files of the shot, and on the photos that were merged from it. So a photo is never sent only because something else was deleted. The user can allow all photos of the phone, or say what such a photo of the phone shows.
- A panorama, HDR or stacked photo shows its sources. It takes the origin "phone" from them, and "screenshot" or "document" if one of them is that. It is only sent if all its sources may be sent. If a source was deleted for good, the result still knows this. Merged photos from earlier versions do not. In an account that has or had photos of a phone, they are not sent, unless the user says that they are not from a phone.
- The assistant often looks at several photos in one step. The server asks once more at the end of the step, and leaves the pictures out if one of them is not allowed any more. A request that the provider has already received cannot be called back.
- The archive of a project takes along what its photos demand because of files that stay behind, such as the JPEG of a RAW file. In the other account only the answer of that account counts. Archives of version 0.53 and earlier do not have this. Their photos without a source get `unknown`, also in an account without a phone, and the AI only sees their photos of a phone with "yes", or once the user has said what a photo shows.
- **What the user says about a photo** frees it only from then on. What was said before the other file was deleted does not count, and undo takes it back.
- **A page belongs to one account.** If somebody else has logged in on another tab, the server refuses the answer of the older page.
- **Descriptions count like the photo.** They say what a screenshot or a letter shows. After a "no", or while a photo waits for an answer, its description is not sent either: not for the search, not to the service that compares texts, not to the assistant, and not in the earlier messages of a chat. This is checked right before the request, and for all files of a shot. If a service fails and another one gets the same question, it is checked again before the second attempt. The reason for stars that the assistant has given counts as a description, and so do the steps of an earlier answer, which have the words of a search and the names of masks. An answer counts as given with the most that was allowed while it was written. The texts stay on the server, where the user still finds photos by these words. The assistant does not: that a word finds a photo tells what is written about it. It finds these photos by name, camera, lens, date, project, folder and what the server itself has recognised. After a new "yes" they count again. The search by meaning does not wait for descriptions that may not be sent.
- **What the assistant still sees.** File name, date, stars and projects of these photos, if the user asks for photos. Without them it could not sort or rate anything. The answer "No" and the user guide say so.
- If a phone sends a file that the account already has from a computer, the photo keeps its source. The user has imported it there, so the AI treats it like the other photos of the computer. The other way round, a photo of the phone stays one.
- After a backup of the server was restored, photos that are newer than the backup are found on the drive, but not where they came from. In an account with photos of a phone they get the origin `unknown`. Lists show them like photos of a camera. The AI only sees them with "yes" for all photos of the phone, or once the user has set the origin. The details of such a photo say "It is not known whether this is from your phone". "Sort out" counts them as a group of its own, which opens the library with only these. There the user selects any number of them, and says "From the phone" or "Not from the phone". From then on they wait for the AI like others, as far as it is allowed. In an account without photos of a phone, nothing changes. If the restore replaces a server that is still there, it first reads from that one who had photos of a phone and what they had allowed, as the backup can be older than both. Of two answers, the more careful one counts. The same goes for what was said about a photo since the backup: that it is from a phone, that it is a document, or what a deleted file demanded. On a new computer, nothing is left to ask, and the first photo of a phone could have come after the backup. So there, every photo that the backup did not know gets the origin `unknown`, also in an account without a trace of a phone. This is the only case in which such an account is asked: what was sent cannot be taken back, and one answer is enough for all of these photos. The same counts for an account that the replaced server did not have. With a backup that is up to date, there are no such photos and no question. The restore says how many there are for each account and where to find them, without names of files.
- **What cannot be avoided:**
  - A RAW file without a source that is read and sent before its JPEG file has begun to arrive. The backup cannot cause this, as the app marks both files. It is left for files that came another way. All RAW files would have to wait to avoid it.
  - What the provider has already received when the consent is taken back. For the analysis this is one request of at most 180 seconds for each photo in work, for the assistant what it has seen until its running answer ends.
  - A "no" that did not arrive is sent again by its device. If another device has said "yes" meanwhile, the late "no" replaces it. That is the safe direction, and the user can say "yes" again.
  - The server marks the photos of earlier apps before it can send anything. If the database of SQLite is locked for more than 15 seconds at that moment, the start ends with an error, and nothing is sent.
  - Earlier messages of a chat are left out if the account allows less than at that time. If the user only says about one photo that it is a document, the text about it stays in this chat.
- With "without screenshots and documents", what rules and the model have found to be screenshots and documents has a kind, but no description and no suggestion.
- **The order.** Today a photo waits for the AI from its import on, and the model of the look runs later or never. So with "without screenshots and documents", a phone photo is only sent once its kind is known. If the model cannot say, because the recognition of things is off, the photo is not sent until the user allows it for all. Such photos keep their place in the queue, but no number shows them as waiting. For films, the rules are enough.
- The note beside the question says who receives the photos, as the AI functions do.

### Limits of the plan

A phone has thousands of photos. The first backup would use the plan for days. So phone photos wait behind all others, and the first backup analyses the newest first. The header says how many wait, as it does today.

## Sort out

A view in the library, reachable from the filters and from the page of the backup:

```
Sort out phone photos                         1,240 photos · 3.1 GB

  Suggested to delete        212 · 640 MB     [Look at them]
  Screenshots                388 · 410 MB
  Documents                  141 · 380 MB
  Notes                       95 · 210 MB
  Received                   404 · 1.4 GB
  Several shots of a scene    57 groups
```

A group opens as a grid with the existing selection. Each photo shows the reason. The actions are those that exist: move to the trash with "Undo", and new: **Keep**, which ends the suggestion for good. "Select all" and the trash take the whole group in two taps. Screenshots can be narrowed down by age, because old ones are the ones that are outdated.

"Several shots of a scene" leads to the similar photos with "Keep the best", which exist and need no AI.

On a phone the group can also be gone through one by one: swipe up to keep, down for the trash, as the large view already follows the finger.

Photos in the trash are deleted for good as the trash does it today. Their files stay known, so the next backup does not bring them back.

## Delete from the phone

Today "Free up space" keeps a photo on the phone if it is in the trash or deleted on the server. That is right as a protection, and wrong for a user who has just sorted out 600 photos: they stay on the phone and in the backup of Google.

New, as a choice of its own in the same dialog: **"Also what I deleted in Arciva"**.

- The server answers for each checksum `trashed` or `deleted`, which it can already do.
- The app reads each file once more right before, also those that the server still has. The checksum in the log is from the time of the backup, and some apps change a file without a new date. A changed file stays.
- To read 1,000 files takes minutes. So right before Android asks, the app looks once more, without reading: at the time of the last change that Android itself keeps for each file, at the changes that wait, and at the server. What is not as it was stays.
- **A gap remains:** the question of Android names files, not their contents. A file that another app changes while this question is on the screen goes with its change. No app can prevent that, as Android itself deletes the files after the answer.
- Photos in the trash are only offered once the trash was emptied, by the user or by Arciva itself after its time, so that "Restore" never leaves a photo that exists nowhere.
- Photos with changes of the phone are left out, as "Free up space" leaves every photo that has a waiting change.
- The age that the user chooses counts only for photos that the server has. Those that were deleted go whatever their age: who has just sorted out has mostly young photos. With "None of them", only these go.
- The dialog says how many these are, that they are nowhere any more afterwards, and Android asks once more. It asks once for up to 1,000 photos, as before.
- **Android asks only about files that it knows as photos.** RAW files of a camera from a memory card are often none for it, and the app can delete those that it has copied itself. They wait for the answer about the others, and a no keeps them as well. If the last copy of such a file would go, the dialog of Arciva asks once more, with their number, and says that Android does not ask. The app keeps these files unless the interface says that the user has agreed to at least as many. After the answer, the app looks once more whether each of them is as before.
- An app from before does not know this. The interface offers it only if the app says that it can.
- Before Android 11 nothing is deleted from the phone, and the app says so.

## Data

| Where | New | Why |
| --- | --- | --- |
| `assets.source` | `String(16)`: empty, `phone`, `not-phone` if a user or the app said so, or `unknown` if nobody can tell | Filter, sign. Nothing marks a photo again that a user unmarked |
| `assets.kind` | `String(16)`: `photo`, `screenshot`, `document`, `note`, `received` | Filter, sort out |
| `assets.kind_by` | `String(16)`: `rule`, `model`, `ai`, `user` | Nothing replaces the user |
| `assets.keep` | A mark of the user, for both files of a pair | "Keep" ends a suggestion for good, and no analysis touches it |
| `assets.needs_consent` | `String(8)`: empty, `photos` or `yes` | What a file that is gone demanded of the consent, see "What the AI may see" |
| `assets.edits_pending` | A mark, set by an upload that says that edits follow, cleared when the first edits for the photo arrive | No suggested X before the edits are there |
| `assets.placeholder` | `String(40)`, a ThumbHash as text | Tiles without a picture |
| `photo_analyses.discard` | `Integer`, 0 to 100. Reason and sentence in `details` | Suggested X |
| Indexes of the lists | `source` and `kind` in them, and `placeholder` in the index of `assets`, under new names with the old ones replaced. The rows that Rust builds grow by `source` and `kind` | The filter in large libraries, also "without phone photos" |
| Filters | Key `source` beside `origin`, and the kind | Library, map, facets, smart albums, similar photos, searches, projects |
| Pages of `/assets` | The placeholder of each photo. Not in the compact list of all photos | Tiles without a picture |
| Begin of an upload (`UploadInitIn`) | `source`, the ID that the phone gave the photo, stars, flag, label, and that edits follow. The answer names the ID that counts | Source, changes before the backup, marks that arrive with the photo. The album needs no new field: it comes in `folder`, which the backup already sends |
| Setting of the account | AI for phone photos: no, yes, or yes without screenshots and documents. Off at first | Checked wherever photos are sent to the AI |
| New request | Mark photos by their ID and checksum as phone photos | Photos from before |
| Server | An answer that says what it can do, also that it knows `source` | The interface hides the rest, also for the local library |
| Archive of a project | Source, kind, who set the kind, "keep" | A restored project is not unmarked |
| `BackupSettings` of the app | A list of rules instead of `enabled`, `mobileData` and `albums`. Each has `id`, `albums`, `project`, `title`, `mobileData` and `from` | Rules for the backup |
| `BackupLog` of the app | Rule, project, time and where each file came from | State, rules, photos from before |
| App | SQLite file of the local library, with a plugin for rows. It holds the server, by its key, and the account, and per server and account: photos with ID, checksum and place in the gallery (drive, ID of Android, folder, name, size, time taken), projects, stars, flags, labels and edits, all waiting changes, and what the server confirmed (project created, photos arrived, photos marked, the answer about the AI) | Photos, projects and changes of the phone, safe from the WebView |
| App | In the same file, for each photo: its state (here, gone, removed by the user, "In the trash of Arciva", "Deleted in Arciva", or the old row of a file that was changed), and the kind that its album gives without a server | "Photos that are gone", photos that were deleted in Arciva, screenshots without a server |
| App | File of "Save as a file": the projects, marks, edits, versions and looks of the local library, with the checksum of each photo | The only protection of edits without a server |
| App | Addresses below `/_phone/` for the pictures of a photo of the gallery | Pictures of the local library |
| App | Call that answers which sizes of which photos are on the phone, and an event when that changes | Blurred tiles, "With a picture on this phone" |
| App | Choice for mobile data, counter of the month, and mobile data that is allowed for a while: until a time or for a project | Saving |
| App | Per kept project: 2048 px or "Keep small" | Projects that are just looked at |
| App | Runs `backup` and `backup-mobile`, and per rule and server that its project was created | Network, projects that were deleted |

All columns go into `models.py` and `ADDED_COLUMNS`, for PostgreSQL and SQLite. An older server ignores the new fields of the upload. The app asks the server once what it can do and hides what it cannot, because the app can be newer than the server.

Every request is limited to the account. Tests use a second account: its phone photos are neither marked, filtered nor suggested by the first.

## Not planned here

- **Deleting by itself** after some days. Android asks for every deletion anyway.
- **Which phone** a photo comes from. One column more, once somebody backs up two phones into one account.
- **Reading the text of documents** to search in it. The description of the AI already contains readable text.
- **Announced photos**, whose changes arrive before the original. Later, as a change of its own.

## Decisions

Each can be changed until its part is built.

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| 1 | Does the library start without phone photos? | No. The filter is one tap, is remembered on each device, and a smart album keeps it | A hidden default makes photos seem lost |
| 2 | One project for all phone photos, or one per year? | One per rule. Years are smart albums | A rule stays simple, and 30,000 photos in a project work |
| 3 | When may a trashed photo leave the phone? | Only after it is deleted for good on the server | "Restore" must never leave a photo that exists nowhere |
| 4 | Suggested X for photos of a camera? | No | A strict judge is right for snapshots, and wrong for work |
| 5 | Mobile data at the start | "Changes and lists". A limit for pictures is off until the user sets one, and then starts at 500 MB | Nobody is surprised by a bill |
| 6 | Announced photos | Not in this change. Changes follow the original | It is a new state on every device. Later, as a change of its own |
| 7 | Logout with a library on the phone | The app asks. "Keep locked" is the first choice | Whoever logs out may hand the phone on. Nothing is lost, and the same login shows it again |
| 8 | Start without a server | The camera album, others can be added | As the backup does |
| 9 | AI for phone photos | Asked once, off at first, and screenshots and documents are left out unless the user includes them | They show accounts, chats and codes |
| 10 | Who sends changes while the app is closed | Nobody. The background run sends files. Changes are sent by the interface when the app is open | Otherwise the protocol of changes would exist twice, in TypeScript and in Kotlin |
| 11 | Tiny pictures | ThumbHash: about 25 bytes, MIT, with Rust and JavaScript code of its author | Keeps the shape and colours of the photo |
| 12 | Address of the interface | `arciva.invalid` without a server, that of the server with one. Changed while building: at first it should stay the same | Android does not pass on the content of requests that change something, and a foreign address would need CORS on every server |

## What is still open

The concept was read against the code of the app, the server and the interface, and once more for ways to lose data. A second reader tried to refute each finding, and what he called right only in part was taken over as far as he agreed. The facts of Android were looked up ([research.md](research.md#facts-of-android)).

- **Mobile data was only tried as a metered Wi-Fi**, and no backup of more than 6 hours (task 2.8). The other checks on the Redmi A3 are tasks 4.12, 6.10 and 9.3.
- **The sizes of the pictures** were measured with free photos of the web, not with those of a phone. The megabytes that "Load" names stay an estimate.
- **The model of the look** was measured with generated documents and notes only (task 7.1), not with real ones.
- **The limit for a suggested X** was measured with free and generated photos (task 8.2), not with real phone photos.
- **RAW files on older versions of Android** than 15, and other kinds than DNG, were not tried (task 5.2).
