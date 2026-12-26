# Photos of the phone

## In short

- A photo knows **where it comes from**. "Phone" is a property of the photo, not a keyword that a user could lose by editing texts.
- A photo of a phone has a **kind**: photo, screenshot, document, note or received. Rules and the model of the search by the look find it on the server. Nothing leaves it.
- The AI adds a **suggested X**, as it already suggests stars and picks. It is strict for phone photos only.
- The **backup has rules**: albums → project → network. One background run sends what the present network allows.
- On mobile data the app is **saving**: changes and lists cross the network, pictures only if the user asks. Photos without a picture on the phone stay visible as blurred tiles.
- The phone gets a **local library**: photos of the gallery, projects and changes, kept on the phone. With it, photos can be edited before their backup, and the app works **with no server at all**. A server can be connected later, and nothing is lost.
- All of it builds on what exists: checksums, uploads that continue, the log of the backup, the reject flag, the trash, known files, the filters of the library.

## What exists, and what it is used for

| Exists | Used for |
| --- | --- |
| Backup with `WorkManager`, albums, `BackupLog` per file | Rules, state per file |
| Card imports send into a project through the same `Sender` (`SourceFile.project`) | Project of a rule |
| `folder` in `UploadInitIn`, sent by the backup | Album, as a hint for the kind |
| Flag `rejected`, shown as X | What a suggested deletion becomes |
| Suggested stars and picks from `photo_analyses.score` | Pattern for the suggested X |
| Model for the search by the look (`LOOK_MODEL`), turns words and pictures into vectors | Kinds without the AI |
| Similar photos with "Keep the best" | Copies of the same shot |
| Trash, and deleted files stay known | Deleted photos do not come back with the next backup |
| "Free up space" with a check of each checksum | Delete from the phone |
| Filters as JSON, also in smart albums | Filter by origin and kind |

## Origin

`assets.origin` is `phone` or empty. A column and not a keyword, because:

- filters over 300,000 photos need an index,
- keywords are written to files and exports, and a user can remove them,
- it has to stay true when texts are edited.

**Who sets it.** Only the backup of the app, for files from the gallery of the phone. It sends `origin: "phone"` with the start of the upload. These do not set it:

- memory cards and drives, also if their files were copied to the phone first,
- photos that other apps share with Arciva,
- "From this device" in the import dialog, where a user may pick files of a camera.

**A file that is already there.** If the server has the file from a computer, the origin stays as it is. The first arrival decides.

**Photos from before.** The app knows from its log what it has backed up. After the update it sends these checksums once, and the server marks the photos.

**By hand.** A user can set or remove the origin for selected photos. Then the backup does not change it again.

**Shown** as a small phone sign on the tile and as "From: Phone" in the details. The search finds these photos with "Handyfoto", "phone" and "Handy". The origin is not written into files or exports.

**RAW and JPEG.** Phones with RAW make both files. Both get the origin, as both come from the backup.

## Filter

The filters of the library get **Origin**: all, without phone photos, only phone photos. It counts everywhere the filters count: library, map, smart albums, the photos of a project, the search by words, meaning and look.

A filter that hides photos has to stay visible. The existing row above the photos names it ("Without phone photos") and removes it with one tap.

The library does not start without phone photos: a hidden default makes photos seem lost. The filter is one tap, each device remembers it, and a smart album "Without phone photos" keeps it.

## Kinds

`assets.kind` for photos with the origin phone:

| Kind | What | How it is found without the AI |
| --- | --- | --- |
| `photo` | A photograph | The rest |
| `screenshot` | Picture of the screen, also a screen recording | Album or name "Screenshots", `Screenshot_…`, PNG with the size of a screen and no camera in the metadata |
| `document` | Paper, letter, receipt, slide, whiteboard | Model of the look |
| `note` | Shot to remember something for a short time: price tag, parking place, label, serial number | Model of the look, uncertain |
| `received` | Picture from a messenger, a download, a meme | Album such as "WhatsApp Images", "Telegram", "Download", no camera in the metadata |

`assets.kind_by` says who found it: `rule`, `model`, `ai` or `user`. A later source replaces an earlier one in this order, and nothing replaces the user.

**Model of the look.** The recognition keeps a vector for each photo. The same model turns sentences into vectors. So "a photo of a printed document" and a few more sentences can be compared with each photo, on the server, for nothing. Whether this tells documents and notes apart well enough has to be measured first (task 7.1) with photos made for the test. If not, both stay with the AI.

**With the AI functions** the analysis answers the kind in the same request as description and stars. It costs no further request.

Kinds are filters of the library as well, and words of the search ("Screenshot", "Dokument").

## Suggested deletions

The AI already says what a photo aims for and gives points. For phone photos it gets one more question: **would the owner miss this photo in a year?** It answers with a number from 0 to 100 and one reason of a fixed list:

| Reason | Example |
| --- | --- |
| `accident` | Pocket shot, black, finger, heavily blurred |
| `copy` | Almost the same as a better shot beside it |
| `outdated` | Screenshot of a route, a code, a delivery state |
| `short-lived` | Parking place, shopping list, price tag |
| `no-content` | Meme, forwarded picture, advertisement |

Stored in `photo_analyses.discard` (the number) and in `details` (reason and sentence). A photo gets a suggested X if the number is under a limit. The limit is chosen so that a wrong suggestion is rare (task 8.2 measures it).

Rules:

- **Only for the origin phone.** Photos of a camera are never suggested for deletion.
- **A suggestion is not a reject.** It looks different from the X of the user, as suggested stars do. Filters for rejected photos do not count it. It ends when the user rates, picks, rejects or keeps the photo.
- **Documents are treated with care.** A contract or a receipt looks dull and is important. A document only gets a suggestion with the reasons `accident` or `copy`. It is sorted by its kind instead, so that the user decides about all of them at once.
- **People.** A photo that shows a person the user has named is never suggested.
- **Without the AI functions** the only suggestion is `copy`, from the similar photos that exist.
- **RAW and JPEG** have one suggestion, as they have one analysis.

### What the AI may see

Screenshots and documents show accounts, chats and codes. The AI functions were switched on for photos, not for these. So:

- The first rule of a backup asks once whether photos of the phone may be analysed by the AI. Off is the default.
- If it is on, a second choice leaves out what rules and the model have found to be screenshots and documents. They then have a kind, but no description and no suggestion.
- The note beside it says who receives the photos, as the AI functions do.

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

On a phone the group can also be gone through one by one: swipe up to keep, down for the trash, as the large view already follows the finger.

Photos in the trash are deleted for good as the trash does it today. Their files stay known, so the next backup does not bring them back.

## Rules for the backup

Today: `enabled`, `mobileData`, `albums`. New: a list of rules.

```
Rule
  id          made on the phone
  albums      IDs of albums of the phone; an album belongs to one rule
  project     ID of a project, or none for the library only
  title       name of the project, in case the app has to create it
  mobileData  whether mobile data may be used
  from        photos taken before are left out, or none
```

- The settings of today become the first rule, into the library.
- **From a project:** its menu on the phone gets "Photos of this phone", which makes or changes the rule of this project. A new project can get it when it is created.
- **A project that does not exist yet** is created by the backup with the ID from the phone, as card imports do it. A project that was deleted on the server: the photos are safe in the library, the rule is paused and the page says so.
- `from` lets a user start with today. Otherwise the first backup of a rule sends everything in its albums.

**Network.** Android cannot give one piece of work two conditions. So:

- One run is planned with "any network" if at least one rule allows mobile data and has photos waiting, else with "no metered network".
- The run looks at the network it has. On a metered one it sends only the files of rules that allow it, and plans the rest for the next unmetered network.
- If the network changes during a file, the upload stops at the next part and continues later. That exists.

**Imports by hand.** "From this device" in a project on the phone needs the open app today. It should use the same queue, with the network choice of the project. This is its own task (2.7), because the picker of Android gives other addresses than the gallery.

## State of the backup

The backup moves out of the settings to a page "This phone", reachable from the start page. Per rule:

- backed up, waiting, failed, and the size of what waits,
- why it waits: for Wi-Fi, for the server, for the permission, for another account, paused,
- when the last photo arrived, and what is sent now,
- the photos that failed, with the reason and "Try again".

`BackupLog` gets the time at which a file was done. The tiles in the library keep "On phone", and say "Waits for Wi-Fi" where that is the reason. Space is freed on the same page.

## Delete from the phone

Today "Free up space" keeps a photo on the phone if it is in the trash or deleted on the server. That is right as a protection, and wrong for a user who has just sorted out 600 photos: they stay on the phone and in the backup of Google.

New, as a choice of its own in the same dialog: **"Also what I deleted in Arciva"**. The server answers for each checksum `trashed` or `deleted`, which it can already do. The dialog says how many these are, Android asks once more. Photos in the trash are only offered once the trash was emptied, so that "Restore" never leaves a photo that exists nowhere.

## The local library

Two wishes need the same thing: to edit a photo before its backup, and to use the app with no server at all. Both mean that the phone itself knows photos, projects and changes. So this is built once, as the **local library**, and the server becomes a place it synchronises with. [research.md](research.md) compares the ways to build it.

### What it is

- A part of the interface below `shared/api/`. It answers the requests of the interface for what the phone has, as a server would.
- Its data is a SQLite file of the app, not the storage of the WebView: photos with their ID, checksum and place in the gallery, projects, and stars, flags, labels and edits.
- **Photos stay in the gallery.** Nothing is copied or changed. An ID made on the phone points to the file. Edits are values, as everywhere in Arciva.
- **Pictures** come from the app, which already serves photos of the gallery in any size. Editing and export use the renderer of the interface, as kept projects do today.
- The interface asks once what the place it talks to can do, the same question it asks an older server. What is missing is hidden, not broken.

### Edit a photo before its backup

With a server, a photo of the phone is in the local library until the server has it:

- It can be rated, flagged, edited and put into projects at once. The changes are written to the phone at once and survive a restart.
- The upload brings the ID and the checksum, so the server creates the photo with this ID, and the changes follow.
- **When they are sent.** After the original: changes for a photo wait until its upload is complete, and the interface sends them when the app is open. Not in this change, but possible later:
  - *Announced.* On mobile data the app sends what is small: checksum, name, date, a picture of 512 px and the changes, about 50 KB a photo. The server shows the photo as "Original still on the phone", on every device. Edits are safe before the original has moved. The original follows on Wi-Fi. `home-storage` knows such a state for originals that have not arrived at home.
- If the server has the same file already, from a computer, there is one photo, and the changes are merged as for two devices.

### Without a server

The first page offers two ways: **"Use Arciva on this phone"** and "Connect with a server".

| Works on the phone alone | Needs a server |
| --- | --- |
| Timeline of the chosen albums | Backup, other devices, the browser |
| Stars, flags, labels, filters by them and by date | Search by words, meaning and look |
| All edits of the renderer, saved looks, copy and paste of edits | Developing RAW files, camera profiles |
| Projects, made and filled on the phone | AI functions, recognition of people and things |
| Export as JPEG with up to 24 megapixels, share, save to the gallery | Merging to HDR and panoramas, films, photo books |
| Memory cards, copied to the phone | Shared galleries |
| Lock of the app | Kinds and suggested deletions, except screenshots by their album |

- **No account.** The library belongs to the phone. The lock of the app protects it.
- **RAW files** show the picture that the camera put inside them, and say that a server develops them.
- **Removing a photo** from Arciva leaves it in the gallery. Deleting it from the phone is a second question, which Android asks again.
- **A photo that disappears from the gallery** disappears from the timeline. Its changes are kept for 30 days, in case it comes back, for example after a move between folders.
- The only copy of the edits is on the phone. The settings say so, and offer to save them as a file. The backup of Android can take the file of the library as well, since it is small.

### A server later

"Connect with a server" in the settings, at any time:

1. The user logs in. The library of the phone now belongs to this account.
2. The user sets the rules of the backup. Photos are sent with their IDs, projects are created with theirs, changes follow. Sending a project twice changes nothing, which the server already guarantees.
3. Until a photo has arrived, it is "On phone", as above. Nothing has to be done at once, and nothing is asked twice.

Photos that no rule covers stay on the phone only, with their changes. The page "This phone" counts them.

**Logging out** asks what happens with the library of the phone: it stays on the phone without an account, or it is removed from Arciva. What was kept of the server is removed in both cases, as today. Staying is the first choice.

## On the way

A phone is often on mobile data, and its user may not want to spend it. Today the app knows two states, connected and not. It needs a third.

### Three states of the connection

| State | When | What crosses the network |
| --- | --- | --- |
| **Full** | A network that is not metered | Everything |
| **Saving** | A metered network, and all the user has allowed is used up or nothing is allowed | Changes and lists. No pictures, no originals, unless the user asks for them |
| **None** | No network, or the server does not answer | Nothing. Exists |

Changes are stars, flags, edits and projects: a few kilobytes. Lists say which photos exist: about 0.2 KB a photo. Both are cheap and keep devices in step, so Saving still sends and asks for them.

All requests of the app already pass `OfflineServer`, which answers from the phone when there is no connection. Saving is the same place: lists and changes go to the server, pictures are answered from the phone or with "not here". The interface learns the state as it learns today that the connection is gone.

The user chooses in "This phone":

```
With mobile data
  ( ) Nothing
  (•) Changes and lists                    the start
  ( ) Also pictures, up to [ 500 MB ] a month
  ( ) Everything
Used this month: 120 MB of 500 MB
```

- The app counts what it sends and gets on metered networks itself, pictures and uploads apart. At the limit it falls back to Saving and says so.
- The "Data Saver" of Android counts as Saving, whatever is chosen.
- Rules of the backup with mobile data (see above) are a choice of their own and are counted as well. At the limit they wait too, and the page says why.

### What the user sees

A photo is in one of these places, and its tile says which:

| Where | Tile | What works without data |
| --- | --- | --- |
| Only on the phone | Picture, sign "On phone" | Everything, see the local library |
| On both | Picture | Everything up to the picture that is on the phone |
| On the server, picture on the phone | Picture | Look, rate, edit with the preview |
| On the server, nothing on the phone | **Blurred colours and a cloud** | Rate, flag, move to a project or the trash |

**The blurred tile.** Each photo gets a tiny picture of about 30 bytes that is part of the list (`assets.placeholder`). So the timeline keeps its form and colours, and nobody takes a grey field for a missing photo. A tap offers "Load this photo", with its size.

**A row above the photos** says what is missing and what it costs:

> 1,240 photos are on the server only. Pictures are not loaded with mobile data. **Load these 60 · about 3 MB** · **Only on this phone**

- "Load" takes the photos on the screen or the whole project, and names the megabytes before.
- "Only on this phone" is a filter: what can be opened and edited now.
- The list of projects says "320 photos · 40 on this phone".
- For a while, mobile data can be allowed: "for 15 minutes" or "for this project". It still counts against the month.

### Which size for what

The server has these pictures of every photo. The sizes in kilobytes are estimates and have to be measured (task 6.1).

| Picture | Long edge | About | Used for | 1,000 photos |
| --- | --- | --- | --- | --- |
| Placeholder | 32 px, blurred | 0.03 KB | Tile without a picture | 0.03 MB |
| Grid, small | 256 px | 12 KB | Grid in Saving, 4 and more columns | 12 MB |
| Grid | 512 px | 40 KB | Grid with 3 columns on a phone | 40 MB |
| Grid, large | 1024 px | 150 KB | Open photo in Saving, 1 or 2 columns | 150 MB |
| Preview | 2048 px | 600 KB | Open photo, zoom, editing | 600 MB |
| Original | all | 5 to 30 MB | Zoom beyond the preview, export in full size | 5 to 30 GB |

A phone screen is 1,080 to 1,344 px wide. So:

- **To browse, 512 px is enough**, 256 px with many columns. A month of 300 photos is 4 to 12 MB.
- **To judge and edit, 2048 px is right**, and is what the app edits with today. In Saving, an opened photo starts with 1024 px, which fills the screen, and loads 2048 px when the user zooms or edits and allows it.
- **Originals never go over mobile data** by themselves. Edits are stored as values, not as pixels. The server applies them to the original, so a preview is enough to edit and nothing is lost in quality.
- **Photos of the phone need no data at all.** The app makes its own pictures from the file in the gallery.

"Keep on this phone" for a project stays the way to prepare a trip: 2048 px of everything, loaded on Wi-Fi. New beside it: **"Keep small"**, with 512 px only, for projects that are just looked at. It is a twelfth of the size.

### Nothing gets lost

| Danger | Protection |
| --- | --- |
| An original is deleted from the phone before the server has it | Exists: the server confirms each checksum right before. New: not while changes for it wait |
| Changes stay on the phone and the phone is lost | Changes for photos of the server are sent in every state but "Nothing". Those for a photo of the phone follow its original, so they are as safe as the photo. "This phone" says how many wait |
| Two devices change the same photo | Exists: merged, the later one wins, the other one is kept as a version |
| The app is closed while changes wait | They are on the disk, and are sent when the app is opened the next time. "This phone" and the notification of the backup say that changes wait |
| The app is removed while changes wait | Cannot be prevented. The page and the row above the photos say that something waits |
| A photo is deleted in the gallery before its backup | Its changes are dropped, and the page names the photo |
| Pictures fill the phone | Exists: 2 GB for pictures that were shown, the oldest go first, 500 MB stay free. Kept projects are not removed |
| A list is old, because Saving asked nothing | Lists are asked for in Saving. With "Nothing", the row says from when the list is |

## Data

| Where | New | Why |
| --- | --- | --- |
| `assets.origin` | `String(16)`, empty or `phone` | Filter, sign |
| `assets.kind`, `assets.kind_by` | `String(16)` each | Filter, sort out |
| `photo_analyses.discard` | `Integer`, 0 to 100 | Suggested X |
| Index | `(user_id, origin, kind)` for photos with an origin | The filter in large libraries |
| `UploadInitIn` | `origin`, `album` | From the app |
| New request | Mark photos by their checksums as phone photos | Photos from before |
| `BackupLog` of the app | Rule and time of each file | State |
| `assets.placeholder` | `String(40)`, a blurred picture as text | Tiles without a picture |
| Lists of photos | The placeholder of each photo | The same |
| App | Choice for mobile data, counter of the month | Saving |
| Uploads | The ID that the phone gave the photo | Changes before the backup |
| App | SQLite file of the local library, with a plugin for rows | Photos, projects and changes of the phone |
| Server | An answer that says what it can do | The interface hides the rest, also for the local library |

All columns go into `models.py` and `ADDED_COLUMNS`, for PostgreSQL and SQLite. An older server ignores the new fields of the upload. The app asks the server once what it can do and hides what it cannot, because the app can be newer than the server.

Every request is limited to the account. Tests use a second account: its phone photos are neither marked, filtered nor suggested by the first.

## Not planned here

- **Deleting by itself** after some days. Android asks for every deletion anyway.
- **Which phone** a photo comes from. One column more, once somebody backs up two phones into one account.
- **Reading the text of documents** to search in it. The description of the AI already contains readable text.

## Decisions

These were open, and are decided now. Each can be changed until its part is built.

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| 1 | Does the library start without phone photos? | No. The filter is one tap, is remembered on each device, and a smart album keeps it | A hidden default makes photos seem lost |
| 2 | One project for all phone photos, or one per year? | One per rule. Years are smart albums | A rule stays simple, and 30,000 photos in a project work |
| 3 | When may a trashed photo leave the phone? | Only after it is deleted for good on the server | "Restore" must never leave a photo that exists nowhere |
| 4 | Suggested X for photos of a camera? | No | A strict judge is right for snapshots, and wrong for work |
| 5 | Mobile data at the start | "Changes and lists". A limit for pictures is off until the user sets one, and then starts at 500 MB | Nobody is surprised by a bill |
| 6 | Announced photos | Not in this change. Step 1 only: changes follow the original | It is a new state on every device. Later, as a change of its own |
| 7 | Logout with a library on the phone | The app asks. "Stays on this phone" is the first choice | It is the only copy of the edits |
| 8 | Start without a server | The camera album, others can be added | As the backup does |
| 9 | AI for phone photos | Asked once, off at first, and screenshots and documents are left out unless the user includes them | They show accounts, chats and codes |
| 10 | Who sends changes while the app is closed | Nobody. The background run sends files. Changes are sent by the interface when the app is open | Otherwise the protocol of changes would exist twice, in TypeScript and in Kotlin |
| 11 | Tiny pictures | ThumbHash: about 25 bytes, MIT, with Rust and JavaScript code of its author | Keeps the shape and colours of the photo |

## What the check changed

The concept was read against the code of the app, and the facts of Android were looked up ([research.md](research.md#facts-of-android)). This replaces what is written above where both differ.

**A rule is not an import that somebody asked for.** Today `Sender` sends every file that has a project, whatever the server says about its checksum. That is right for a memory card, and wrong for a rule: a photo in the trash would come back. So `Sender` gets two cases. For a rule: a new file is sent into the project, a present one is only put into the project without its bytes, and trashed or deleted ones are finished without sending.

**A rule counts for all photos of its albums**, from `from` on, also for those the server already has. The log keeps the project of each file. A file whose rule names another project waits again, and is only put into that project. Nothing is taken out of a project by a rule.

**Two runs instead of one.** A waiting run keeps the condition it was planned with. So there are two: `backup` on networks that are not metered, for everything, and `backup-mobile` on any network, only for files of rules with mobile data. The second one is planned again whenever such a file is added. Before each file it checks that the network is still allowed and the limit of the month is not reached. "Metered" is not the same as mobile: a Wi-Fi network can be metered, and the rules follow what Android says.

**Long backups.** With the target Android 15, work in the foreground of the kind "data sync" may run 6 hours a day while the app is in the background. With 10 Mbit/s that is about 27 GB. Uploads already continue per file. New: the first backup of a rule, which the user starts and watches, runs as a transfer that the user started (Android 14 and later). The page says that a large first backup takes several days, or one evening with the app open.

**Saving has three places, not one.** `OfflineServer` only sees what the page reads: lists and pictures. So: (1) `OfflineServer` holds back pictures, (2) the interface asks the app for the state before it sends or loads something large itself, such as an upload by hand, a film or a download, (3) `Sender` for the backup. The counter of the month reads the mobile bytes of the app from Android (`NetworkStatsManager`, for the own app without a permission), so nothing is missed.

**A project is created once.** The rule remembers that its project was created. After that, a project the server does not know was deleted by the user: the rule is paused, and its photos go to the library.

**How a row finds its file.** The ID that Android gives a photo changes after a move to another drive, after its list of media is rebuilt, and on another phone. So a row of the local library keeps the drive, this ID, folder, name, size, the time it was taken, and the checksum once it is known. A photo that is gone is looked for by name, size and time, then by checksum. A restored library on a new phone matches by checksum only.

**What is tied to an account today** and has to work without one: the pictures of the gallery (`/_phone/`), the list of the photos of the phone, the log with its checksums, copies of memory cards, and photos that other apps share. They get the owner "this phone" until a server is connected.

**Pictures in full size.** The app serves pictures of the gallery with 64 to 2048 px, and whole files only for JPEG, PNG, WebP and GIF. Editing and exporting a HEIC photo of the phone needs a new address that gives the decoded photo by its ID of the phone, with a limit of pixels and without an account.

**Photos from before.** The log does not know whether a file came from the gallery or from a memory card. Marked are only entries whose file still exists outside the folder of card copies. The rest can be marked by hand. From now on the log keeps where a file came from.

**Films** are in the timeline and in projects, can be rated and flagged, and open in the gallery. They are not edited. They get the origin, and screen recordings the kind screenshot. In Saving, a film of the server is only played after a tap that names its size.

**Permissions.** If the user allows only selected photos (Android 14 and later), the app without a server shows these and offers to allow all. The backup stays off, as today. Before Android 11 nothing is deleted from the phone, and the app says so. Deleting asks once for up to 2,000 photos. In a store, the access to all photos has to be declared, and a gallery with a backup fits what Google allows.

**RAW files of phones.** Android decodes DNG, and gives the picture inside the file if there is one. No official page says from which version, so task 5.2 stays.

**The backup of Android** takes up to 25 MB for an app, every night on Wi-Fi, and does not count against the storage of the user at Google. The file of the library is in it. Pictures the app has made are kept where the backup leaves them out.

## What is not checked

The check was stopped by the time that was given. Done: the facts of Android, and the reading of the app for Android. **Not done:** the readings of the server, of the interface and of the loss of data, and the second look that tries to refute each finding. The findings above about the app were confirmed by hand for `Sender`, the plan of runs and the creation of projects, the others not. Task 0.1 finishes this before part 1 starts.
