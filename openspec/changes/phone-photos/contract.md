# What the app, the interface and the server say to each other

For those who build parts 1 to 3 at the same time. [design.md](design.md) says why. If one side needs something else, change it here first.

## Server

| Request | Content |
| --- | --- |
| `GET /v1/features` | `{"features": ["photo-source", …]}`. An older server answers 404, which counts as an empty list. The names are in `backend/app/features.py`. Without `look-steps`, the server leaves out a part of newer edits without an error, see [the API](../../../docs/backend/api.md). The app does not send these |
| Begin of an upload | New: `source`, only `"phone"` or missing. An older server ignores it |
| `POST /v1/uploads/from-phone` | `{"files": [{"asset_id", "sha256"}, …]}`, up to 1,000. Answer: `{"marked": 3}`. IDs of others, wrong checksums and `not-phone` are left out without an error |
| `PUT /v1/assets/source` | `{"asset_ids": […], "source": "phone" \| "not-phone" \| "unknown" \| null}`. Answer: what each photo had before, `{"before": {"<id>": "phone" \| "not-phone" \| "unknown" \| null}}`, for undo. Photos that were `unknown` then wait for the AI, as far as the user allows it |
| Filter `source` | `"phone"` or `"not-phone"`. `not-phone` finds everything that is not `phone`, also photos without a value and `unknown` ones. `unknown` finds only those |
| Source `unknown` | Only the server sets it, when a restored backup does not know a photo and the account has or had photos of a phone. An interface that does not know it treats it like no value: no sign, and part of `not-phone` |
| Photos in lists and details | `source`, `kind`, `placeholder`. Missing means empty |

`photo-source` stands for all of these. Without it, the interface shows neither the filter nor the actions, and the app does not mark photos from before.

## Without a server

The interface has the address `https://arciva.invalid` as long as there is no server. The plugin `ArcivaServer` says what it shows there:

| Call | Answer |
| --- | --- |
| `state` | `alone` opens the local library. Otherwise Android offers the phone or a server. Older apps without this call still ask for an address. When `canConnect` is false the app opens its own library directly and has no server form |
| `state` with a server | `before` is true if the app was used without a server and will be again after `disconnect`. The button there then leads back to this phone |
| `connect({address, settings})`, `disconnect({settings, alone})` | `settings` are the values of the interface that move to the next address, `null` for one that is not set. The app saves them in one step with the address, and puts them into the storage of the next page before anything of it runs. With `alone`, the library of the phone is what comes next |
| `state` on Android | `canSwitch` means a server is configured. `parked` and `alone` are true while the user is in Phone with that server saved. No switch if these fields are missing |
| `switchLibrary({phone, settings})` | Reopens Phone or Cloud with the same server configuration and login. Requires `canSwitch` and an actual change. The settings omit the photo source filter. No logout, transfer of work or change to the backup rules |
| `startAlone` | The user has chosen it. Refused while the app has a server |

- With `alone`, `GET /auth/me` is answered by the local library with the user `this-phone`, who has no email. Nobody logs in or out. In the app, the rules and copies of this user have the owner `""`.
- **Arciva sends nothing from the phone.** `ServerRequests` answers 504 to everything that is not part of the app itself, whatever its address, and the WebView blocks the network. Older WebViews let a WebSocket out nevertheless, so each file of the app also carries a content security policy that only allows the app itself. The interface does not ask: `canDo()` is false for everything that needs a server, and pages that do say so. What is asked nevertheless gets 501 from the local library.
- **The WebView by itself** asks a server of Google about each new form, and `ServerRequests` does not hear of it. `WayOut.kt` closes its way to the network with `ProxyController` as long as there is no server, and opens it when one is connected. Requests of the page wait until the WebView has confirmed the change, 20 seconds at most. After that, there is a page of the app that says why nothing is shown. The app does not use this way for its own requests, such as those that look for a server. Safe Browsing is off without a server, because the services of Google Play look up the addresses for it, past the proxy.
- While parked, the app refuses `connect` and `disconnect`. Return to Cloud to manage the server.

## Local JPEG export

`ArcivaFiles.render({photo, name, edits, edge, quality})` takes the library ID, a JPEG
file name, JSON in the renderer format, the maximum long edge (zero for original size)
and a quality from 1 through 100. It returns `{id}` for a private JPEG or `{}` to use
the local page renderer. The same account can pass the ID to `save` or `share`.
The page calls `release({ids})` on cancellation or when it leaves the dialog. An
ID can no longer be used after that. Shared files remain readable by the receiving
app until the normal cache cleanup.

## App to interface

`ArcivaBackup.status` keeps all fields of today, so that nothing breaks: `enabled`, `mobileData`, `permitted`, `problem`, `completedAt`, `albums`, `photos`, `done`, `failed`, `running`, `sending`. They count all rules together, and `mobileData` is true if a rule allows it. New, all optional:

| Field | Content |
| --- | --- |
| `account` | Whose backup it is, if it is on. `null` if it is off for the account that uses the app |
| `othersBackup` | True if the backup is on for another account |
| `offer` | True if `rules` are only the albums of another account, because this one never had rules. The first `saveRule` without an `id` then begins a list of its own and turns the backup on, as it does without rules |
| `rules` | The rules, see below. **Missing means that the app knows no rules**, such as the one for iPhone. The interface then shows the backup as today |
| `albums[].rule` | ID of the rule that has the album |
| `uncovered` | Number of photos that no rule covers |
| `tooLarge` | `[{name, size}]`, files over the limit of the server. They are not in `failed` |
| `limitBytes` | The limit of the server for one file |

**Several accounts on one phone.** `status`, `ArcivaPhone.photos` and `backedUp` answer only for the account that uses the app: its rules, counts, failures and the file that is sent. The albums belong to the phone. Each account keeps its own rules, but only one backup is on. Who has no rules yet is offered the albums of the last rules, with `project` and `title` `null`. Only `confirmRules`, `change` with `enabled`, and the first own rule turn the backup on for this account, and that of the other one then waits. Changing and removing rules never touches the backup of another account, and removed rules are not offered again. An app without `account` does not say whose rules these are: the interface then compares the `account` of `ArcivaPhone.photos`, and without a match it shows no rules, counts or failures (`backupFor` in `frontend/src/shared/backup.ts`).

A rule in `rules`:

| Field | Content |
| --- | --- |
| `id`, `albums`, `mobileData` | As in the design |
| `project`, `title` | `null` if the rule only backs up |
| `from` | Milliseconds, or `null` for everything |
| `photos`, `done` | Photos of the rule, and those that are finished |
| `waiting`, `waitingBytes` | What is still to send |
| `failed` | `[{name, reason}]` |
| `leftOut` | Photos that came to the phone before `from` |
| `lastAt` | When the last photo arrived, in milliseconds, or `0` |
| `waitsFor` | Why it waits, or `null`: `wifi`, `server`, `permission`, `other-account`, `signed-out`, `other-server`, `month`, `no-library` (the app cannot read its library, and may not know what the user has removed), `not-connected`, `no-internet` (before Android 9, Wi-Fi without internet), `unknown-server` (the same, and the app cannot recognise the server), `wifi-not-used` (Android uses mobile data instead of this Wi-Fi). `month` comes with part 6 |
| `projectGone` | The project was deleted. Photos go into the library, and the rule asks for a project |

An unknown value of `waitsFor` is shown as "Waits".

| Call of `ArcivaBackup` | Effect |
| --- | --- |
| `saveRule({id?, albums, project, title, mobileData, from})` | Makes a rule without `id`, changes it with one. Its albums leave the other rules. `project` can be an ID that the interface has just made. `projectExists: true` says that the server has it, so that the app does not create it again if the user deletes it before the first photo arrives. For a project that only the phone has, it is `false`, and the backup makes it with the title. Answers with `{id}` only, because the new status takes seconds with a large gallery |
| `allow({brief?})` | Asks for the photos. With `brief`, the answer is only `{permitted}` |
| `removeRule({id})` | Nothing is deleted on the phone or on the server |
| `partRules({remove})` | During a logout, while the app still knows the account. The phone goes on with the rules of the account, or with `remove`, its rules and the log of its backup are deleted |
| `takePhoneRules({projects, project?, title?})` | After the library of the phone was taken over: its rules become those of this account, unless it has some. `projects` says for each project of the phone what it is called now, and rules of others lose theirs. `project` and `title` are those of the project that the interface has made for rules without one, if the user has changed something in it. Copies of memory cards belong to nobody then, and nobody sends them without a rule. Nothing is sent before `confirmRules`. The phone keeps the albums without projects. An older app does not know the call; the interface keeps `copied.rules` in `facts` until it has worked |
| `confirmRules()` | Starts the rules on another server or account. Until then they wait with `not-connected` |
| `run({rule?})` | As today: tries failed files again. With `rule`, the first backup of it runs as a transfer that the user has started |
| `change({enabled, mobileData, albums})` | As today, for the first rule. `enabled: true` without rules makes one for the camera |
| `pick({project, title, mobileData})` | The picker of Android. The files wait in the queue of the backup, without `source`. Answer: `{files: 12}`, or `0` if the user went back |

Without a server, `ArcivaShare` has two more calls: `save({key})` puts a shared photo into the gallery and answers with its file `{volume, id}`, and `add({files})` brings such files into the library and answers with `{photos}`, their IDs in the same order, or null.

Without a server, the status also has `copies: [{id, project, title}]`, the folders with copies of memory cards. Photos in them have this `id` as their rule in the library. `selected` says that Android shows only photos that the user has selected. `rules` is never empty: it begins with the camera.

The others answer with the new status, except `pick`. `ArcivaPhone.photos` gives each photo two more optional fields: `rule` and `waitsFor`.

Without a server, two calls of `ArcivaPhone` delete photos from the phone:

| Call | Sent | Answer |
| --- | --- | --- |
| `hasTrash` | | `{possible}`, true from Android 11 |
| `trash` | `{photos}`, up to 500 IDs of the library | `{photos, kept, cancelled}`. Android asks the user. `photos` are those that are now in its trash, and `gone` in the library. `kept` says how many could not go. With a server, it is refused |

`ArcivaFiles` has the call `saveAs({ids})` for one file that was passed before. Android asks for the place. Answer: `{saved}`, false if the user went back. If it cannot be written completely, it is removed again.

## Part 4: the local library

### Server, feature `phone-ids`

All ways to begin an upload take these optional fields. An older server ignores them.

| Field | Content |
| --- | --- |
| `asset_id` | The ID that the phone gave the photo. A wish: the server names the ID that counts, see below |
| `marks` | `{rating, color_label, flag, at}` for the photo in the project of the upload. `flag` is `picked`, `rejected` or `none`, `at` the time of the change. A mark that nobody has set on the phone is left out. The server takes one time for all marks, so the app sends the oldest of those that wait: a newer mark of another device never loses against an old one, and the interface sends each mark with its own time afterwards. Without a project it is ignored. If the photo already has marks there, both are merged like the changes of two devices |
| `edits_follow` | `true` sets `assets.edits_pending`. The first edits that are saved for the photo, in any project, clear it. Also if they are empty |

- Same `asset_id` and same checksum again: the same photo and a new token.
- A new ID, and nothing in the answer says why: the ID is taken by another account or by a photo with another checksum, a photo with this ID was deleted for good or merged into another one, or `sha256` is missing. The server never gives an ID of such a photo again, because files of it may still be removed. So the app always sends the checksum.
- **When the ID counts:** not at the begin of an upload. If the account has the file already (`known`), the ID in that answer only stands for the upload. What counts is `existing_id` in the answer of `POST /v1/uploads/begin`, or `asset_id` in the answer of `POST /v1/uploads/complete`. Before that, the app does not change its own.
- **The ID can still change later:** the server merges a photo with another one that shows the same picture in a different file. Changes for the old ID are then answered with `gone`. The app asks `POST /v1/uploads/check` with the checksum before it believes that. The answer names the photo that counts.
- A photo in the trash behaves as today. The wish changes nothing about it.
- Marks meet those of the server by their time. A mark that the server does not have is added even if it is older, unless the user has taken all marks away there.
- `edits_follow` that is missing or `false` never clears the note. If the app drops edits that it has announced, it sends empty ones.

### App, plugin `ArcivaLibrary`

One SQLite file, whose tables the app makes and upgrades, as the backup reads some of them while the interface is closed. The interface reads and writes rows, and gives them their meaning.

`scope` is the empty text without a server, otherwise `<key of the server> <account>`. `<scope>/phone-<time>` has the rows of a library of the phone after they were copied into this account: no login shows them. Times are milliseconds. Texts with JSON are written `…Json`.

| Table | Columns |
| --- | --- |
| `facts` | `scope`, `name`, `value`. Primary key: the first two |
| | Without a server, `left/<project>/<photo>` says that the user has taken the photo out of the project. The value has its marks and changes in JSON, in case it comes back. The interface writes it. The app reads it for the backup, and moves it if the photo gets another ID. `deleted/<project>` says that the project was deleted. It does not go to an account |
| `photos` | `id` (primary key), `scope`, `state` (`here`, `gone`, `removed`, `trashed`, `deleted`, `old`), `sha256`, `name`, `type`, `size`, `width`, `height`, `taken`, `added`, `album`, `kind`, `rule`, `replacedBy`, `onServer` (0 or 1), `fileDate`. If the app has read the date in the file, `taken` is that one, and `fileDate` is what the gallery says. Otherwise `fileDate` is null. Whether two rows are the same photo is only decided by the date of the gallery |
| `places` | `photo`, `volume`, `mediaId`, `folder`, `name`, `size`, `taken`, `version`, `dated`. Primary key: `volume`, `mediaId`, `photo`. A photo can have several. `taken` is what the gallery says. `dated` is null if Android knows when the photo was taken. Otherwise it is 0 until the app has read the date in the file, and 1 afterwards |
| `projects` | `id` (primary key), `scope`, `title`, `dataJson`, `createdAt`, `updatedAt`, `confirmed` (0 or 1), `gone` (0 or 1) |
| `inProjects` | `project`, `photo`, `rating`, `label`, `flag`, `editsJson`, `addedAt`, `updatedAt`. Primary key: the first two |
| `changes` | `id` (primary key), `scope`, `kind`, `project`, `photo`, `dataJson`, `at`. All that waits for the server, also for photos of the server |

| Call | Effect |
| --- | --- |
| `run({steps: [{sql, values}]})` | All steps in one transaction, or none. Answer: `{results: [{rows: [...], changed: 1}]}`. Only `SELECT`, `INSERT`, `UPDATE`, `DELETE` and `WITH`, one statement each |
| `refresh()` | Compares the rows of the current scope with the gallery, for the albums of the rules. Finds moved files again, makes rows for new ones, marks missing ones as `gone`. Answer: `{added, gone, back, replaced, left}`. After 20 seconds it stops, and `left` says how many files are still to be read: call it again until that is 0. `gone` is certain only when `left` is 0, and after a new list of media of Android only with the second call |
| `checksum({ids})` | Reads the files and stores `sha256`. Answer: `{ids: {id: sha256}}` |
| `status()` | `{version, scope, photos, waiting, gone, broken}`. `broken`: a file that could not be read was put aside, and the library is new. Photos that the user had removed get their row back as `removed` with the next `refresh`, and the backup does not send them before that either. `gone` leaves out photos that the server has |

- `removedInGallery()` answers `{ids}`: the photos that the user has removed and whose files are in the gallery now.
- `findLost()` looks at the gallery for the library without a server, if its file broke and the photos that were removed from it are not found yet. Otherwise it does nothing. The interface calls it before it asks an account about that library.
- `loginMark({email})` answers `{mark}`: always the same text for the same email on this phone, however it was typed. The secret for it stays in the app. The interface keeps it as `login` in `facts`, and compares it.
- `run` fails with the code `refused` (not one of these statements), `full`, `storage` or `failed`.
- Rows are objects with the names of the columns. Long lists are read in pages.
- Android 8 has SQLite 3.18: no `ON CONFLICT … DO UPDATE`, no `RETURNING`, no window functions.
- `run` sees the rows of all scopes. The interface limits each statement to its scope, and keeps the library of another account hidden.
- Each library can have one row in `places` for the same gallery file. The scope comes from `photos`. Refreshing a library preserves the other libraries’ rows.
- If the server names an ID that a photo of another scope has, the row keeps its own ID.
- After `photoId`, the interface writes nothing with the old ID. A list in `dataJson` can name a photo twice after two rows became one.
- `album` is the ID of the album, as in the rules.
- `ArcivaBackup.status()` names in `account` whose rules it returns. The interface uses no rules without this name, or with another one.
- If the key of a server becomes known, the libraries of all accounts of its address move to the key, not only that of the present account.
- A file that the server has lost gets `onServer` 0 again, and the backup then sends it again, although it was sent before.

Events: `photoId` with `{from, to}` after the ID of a photo has changed in all tables, and `changed` after the app itself has changed rows.

Pictures: `/_phone/library/<id>?size=256|512|1024|2048`, and `/_phone/library/<id>?pixels=<limit>` for the decoded photo, as JPEG and turned upright.

### Rows that the interface writes

Of the content of `changes`, the app only reads `times` of `phone-marks`, for the upload. Otherwise it counts the rows, renames photos in them, and spares photos that have one. Of `inProjects` it reads the marks for the upload, and whether edits follow.

| Table | What the interface puts there |
| --- | --- |
| `facts` | `library.<other scope>` with `apart` (the user began empty, the other library stays locked) or `taken` (it was taken over). Without a row, the user is still asked |
| `facts` | `login`: the mark of the email with which the library was used, written with each login and start. Only a library with the same mark is offered after a change of the server, or that of the phone itself (empty scope). One without this row is never offered |
| `projects` | A project made on the phone: `confirmed` 0, and a change `project`. The project of a rule: `confirmed` 0, and no change, because the backup makes it. A project of the server that a photo of the phone is in: `confirmed` 1. `gone` 1 when the server does not list it any more, or when the rule says `projectGone`. `dataJson`: `{client, note, tags, archived}` |
| `inProjects` | **The app makes no rows here.** After each look at the gallery, the interface puts the photos of a rule into its project. `rating`, `label` and `flag` are empty until the user sets them, and `none` or 0 after they are taken away. `editsJson`: `{"quick_fix": {…}}`, or `{}` if the user has taken away all edits |

| `kind` in `changes` | What waits | `dataJson` |
| --- | --- | --- |
| `project` | A project of the phone, or a change of a project. The values are in its row | Empty for a project that was made on the phone: all of its values count. `{changed: ["title", …]}` if the server may have it already: only these values are sent, and the others stay as they are there |
| `link` | The photo in the project. Not for the project of its rule, into which the backup puts it. If the rule leads somewhere else before the upload, photos with marks or edits get this row for the project that they were in | |
| `phone-marks` | Marks of the photo in the project. The values are in `inProjects` | `{times: {rating, label, flag}, base}`. `times` has the time of each mark that waits. A mark that is missing there has arrived. Without `times`, `at` counts for all. `base` is what the server has got, if the user has changed marks again meanwhile |
| `phone-edits` | Edits of the photo in the project. The values are in `inProjects` | `{base}`, as above. `{"drop": true}` if edits were announced and are not to be sent, also together with `base`. New edits remove `drop` |
| `version` | A version of the edits | `{name, adjustments}` |
| `look` | A saved look, only without a server | `{name, category, adjustments}`, and `own` as in the answer of the server. The edits and a look over them cannot become one here: only the server calculates the table for it, so the phone refuses with 422. A look at full strength without edits is kept |
| `marks`, `edits` | The outbox: changes that no library has taken over yet, also for photos of the server | As in `shared/saving/outbox.ts` |

- A photo, a project and a kind have one row, apart from `version`. After two photos have become one, there can be two: the later one counts.
- Marks that were set at different times are sent one after the other, the oldest first, because the server has one time for all marks of a photo.
- `facts` has the names `rules` (which rule leads to which project, to notice a change), `pairs`, `copied.at/<scope>` and `copied.project/<ID>` (when another library was copied into this one, and which project became which), `copied.rules` (the rules of the phone have not followed yet), `was.photo/<ID>` and `was.project/<ID>` (what the server has, while the library is open on the phone without an account), `login` (a mark of the email), `owner` (only without a server: the scope of the account that has left its library to the phone), and `take.…` during a copy.
- Without a server, `changes` is filled as well. So connecting one later sends everything.
- Dropped edits: the server clears its note when it gets edits, also if they are the same as before. So the interface sends the edits back that the server has. Empty ones would replace those of another device.
- If the photo is in no project on the server any more, no request clears the note `edits_pending`. The photo then gets no suggested X until it is edited again.

### File of the edits

JSON in UTF-8, written and read by `editsFile.ts`. Times are milliseconds.

```json
{"format": "arciva-edits", "version": 1, "saved": 1798483632693,
 "photos": [{"sha256": "…", "name": "…", "type": "image/jpeg", "size": 1, "width": 1, "height": 1, "taken": 1}],
 "projects": [{"id": "…", "title": "…", "client": null, "note": null, "tags": [], "archived": false,
   "created": 1, "updated": 1, "phone": false,
   "photos": [{"photo": 0, "rating": 5, "label": null, "flag": null, "edits": {}, "added": 1, "updated": 1,
     "versions": [{"name": "…", "edits": {}, "at": 1}]}]}],
 "looks": [{"data": {"name": "…", "category": null, "adjustments": {}}, "at": 1}]}
```

`photo` is the place in the list `photos`. `phone` marks the project that the app has made itself. A photo in it is only in the file if it has marks or edits. An app refuses a higher `version`, so a change that older apps can ignore keeps the number. While a file is read, its rows are in the scope `file`, which is empty before and afterwards. `facts` has `edits.saved` and `edits.asked` for the notice.

### Answers of the local library

`send()` asks the library first. Photos that only the phone has carry `on_phone: true` in lists and details, `source: "phone"`, and pictures below `/_phone/library/`.

- **Lists of both:** `cursor` stays the number of photos before the page. A list by date is merged by date. In a project sorted by "added", photos of the phone come first.
- **`phone_left_out: true`** in a page of the library: one of the filters is only for photos of the server.
- **Status 501** for what only a server can do with a photo of the phone. Suggestions and turning leave these photos out instead, as the server does with photos it cannot turn.
- **Status 503** if the ID of a photo is changing at this moment. The outbox tries again.
- **Whose login it is.** The app shows the account of last time before the server has answered. Until a new answer of `/auth/me` names this account, no change goes to the server, neither from the library nor from the outbox. If it names another one, the answer is 503.
- An old ID in a request is replaced by the present one.

**The same questions for both.** `backend/tests/fixtures/phone_library.json` has questions and the answers of the real server. `backend/tests/test_phone_library.py` asks the server, `frontend/src/shared/library/__tests__/answers.test.ts` the library. Both compare with this file. So no workflow needs Python and Node together, and a change on one side fails until the other follows. After a change of the server that is meant: `ARCIVA_RECORD=1 pytest tests/test_phone_library.py`. New questions are added to the file by hand, without an answer.

## Part 6: on the way

### Server

`assets.placeholder` is a ThumbHash in Base64, at most 40 characters. It is made with the smallest preview, again when a photo is turned, and by the worker for photos from before. It is in the pages of `/assets` and in a photo, not in the compact list. Missing or `null`: the tile is gray.

### App, plugin `ArcivaOffline`

`status()` gets one more field, `data`. An app without it knows only "connected" and "not connected", and the interface shows nothing of this part.

| Field of `data` | Meaning |
| --- | --- |
| `network` | `free`, `metered` or `none`. With the Data Saver of Android on, a metered network stays `metered` |
| `saver` | Whether Android restricts data in the background for this app |
| `choice` | `nothing`, `lists`, `pictures` or `everything`. Starts with `lists` |
| `limitBytes` | The amount of the month for `pictures`. Starts with 500 MB |
| `state` | `full`, `saving` or `none`, from all of this. A server that does not answer also gives `none` |
| `reason` | Why it is not `full`: `metered`, `saver`, `month`, `choice` (mobile data is forbidden), `no-connection`. Else `null` |
| `used` | `{total, pictures, uploads}` in bytes on metered networks since the first day of the month |
| `allowed` | `{until, project}` while mobile data is allowed for a while, in milliseconds or an ID. Else `null` |

| Call | Effect |
| --- | --- |
| `setData({choice, limitBytes?})` | Keeps the choice of the user. Answers with the status |
| `allow({minutes})`, `allow({project})`, `allow({})` | Loads pictures with mobile data for these minutes, or for the pictures of this project until the network changes, the page is loaded anew or somebody logs out, or no longer. Films, downloads and uploads are not part of what is allowed for a project. Answers with the status. Not possible with `nothing` |
| `may({bytes})` | `{allowed, reason}`: whether something large may be loaded or sent now without a question, such as a film, an upload by hand or a download. `reason` as above, or `unknown` if `bytes` is null and there is an amount for the month. Changes nothing |
| `permit({paths, once?})` | After a yes of the user: lets these addresses out until `release`, or with `once` for the next download. With `/` at the end, it is everything below. Answers `{id}`. Ends when the page is loaded anew or somebody logs out |
| `release({id})` | The action is over |
| `has({paths})` | `{here: [path, …]}`: those of these pictures that are on this phone. `paths` are the addresses from the lists, at most 1,000 at once |
| `keep({…, small})` | As before. `small` says that `pictures` has only the small ones, and comes back in `projects` of the status |
| `photos()` | `{ids, projects}`: the photos whose smallest picture is on this phone, and for each project whose list the app has kept how many of them it has. For the filter "With a picture on this phone" and the list of projects, which do not know the addresses of all pictures |
| `load({paths})` | Loads these pictures because the user asked for them, also in `saving`, not with `nothing`. Answers `{loaded, failed, skipped, full}` when it is done. `full`: the phone has no space to keep more, so the rest is `skipped` and costs nothing. They count for the month, and if its amount is reached on the way, the rest is `skipped`. If it was used up before, the user has seen that and asks all the same |

Event of the window `arciva:data` with `data`, whenever `state`, `reason`, `network` or `allowed` changes. Event `arciva:pictures` with `{paths}` after pictures came to the phone, at most once a second. The app may forget old pictures at its start only, so `has` stays right while the page is open.

### How the app decides

1. No network, or no answer of the server: `none`, `no-connection`.
2. A network that is not metered: `full`.
3. `nothing`: `none`, `choice`. The app then lets no request of the page leave the phone, also none that changes something, and the interface keeps changes as without a connection.
4. Allowed for a while: `full`.
5. `everything`: `full`, unless the Data Saver is on: then `saving`, `saver`.
6. `lists`: `saving`, `metered`.
7. `pictures`: `full` while `used.total` is below the amount, then `saving`, `month`. With the Data Saver `saving`, `saver`, until the amount is used up.

In `saving`, the app answers a picture that is here, and one that is not with status 503 at once, without a question to the server. A developed picture of a RAW file that is here is used without asking whether there is a newer one. "Keep on this phone" waits in `saving` and while mobile data is allowed for a while, and goes on by itself otherwise.

**Large files.** A film, an original, an export, a model, a download and everything that is sent as a file leave the phone on a metered network only if `may` allows it or there is a `permit` for the address. Otherwise the app answers 504 itself, so a part of the interface that forgets to ask costs nothing. Parts of an original for zooming count as pictures. `backend/tests/fixtures/file_addresses.json` lists all addresses with files: a test of the server fails if one is missing there, and a test of the app if `Weight.kt` says something else. With `nothing`, addresses of other servers, such as maps, are refused too.

**Downloads** are made by Android. One that begins on Wi-Fi waits when Wi-Fi ends, except with `everything`. If one begins on a metered network without a permission, the app sends the event `arciva:download` with `{url, bytes}`, and the interface asks and begins it again.

**The import of a card** gets `{mobileData, pastLimit}` with `start` and `tryAgain`. Without `mobileData`, it stops when the network becomes metered, says `problem: "wifi"`, `"month"` or `"choice"` with `bytesLeft`, and goes on by itself with Wi-Fi.

**The counter.** `used.total` counts all bytes of the app on a metered network, from the numbers that Android gives an app about itself, and is compared at each change of the network and at each question. `pictures` and `uploads` are what the app has counted itself.

**The backup.** Rules with mobile data send in every state but `none`. If `choice` is `pictures` and the month is used up, or if a file is larger than what is left, its rule says `waitsFor: "month"`. With `choice` `nothing`, it is `wifi`. The month is asked before each part of a file.

### Interface

- `isConnected()` is false in `none`. Saving is a state of its own beside it.
- `keepProject` takes `small`: then only the pictures of 512 px are loaded, and `KeptProject` has `small: true`.
- Before a film, an upload by hand or a download, the interface asks `may`. If it is not allowed, it names the size and asks the user. The choice of the user counts once. In doubt it asks: if the app does not answer, the state is not known yet, or nobody knows the size.
- An upload by hand that began on Wi-Fi stops when the network becomes metered, keeps its photos, and goes on with Wi-Fi or after a yes.
