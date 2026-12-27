# What the app, the interface and the server say to each other

For those who build parts 1 to 3 at the same time. [design.md](design.md) says why. If one side needs something else, change it here first.

## Server

| Request | Content |
| --- | --- |
| `GET /v1/features` | `{"features": ["photo-source", …]}`. An older server answers 404, which counts as an empty list. The names are in `backend/app/features.py` |
| Begin of an upload | New: `source`, only `"phone"` or missing. An older server ignores it |
| `POST /v1/uploads/from-phone` | `{"files": [{"asset_id", "sha256"}, …]}`, up to 1,000. Answer: `{"marked": 3}`. IDs of others, wrong checksums and `not-phone` are left out without an error |
| `PUT /v1/assets/source` | `{"asset_ids": […], "source": "phone" \| "not-phone" \| "unknown" \| null}`. Answer: what each photo had before, `{"before": {"<id>": "phone" \| "not-phone" \| "unknown" \| null}}`, for undo. Photos that were `unknown` then wait for the AI, as far as the user allows it |
| Filter `source` | `"phone"` or `"not-phone"`. `not-phone` finds everything that is not `phone`, also photos without a value and `unknown` ones. `unknown` finds only those |
| Source `unknown` | Only the server sets it, when a restored backup does not know a photo and the account has or had photos of a phone. An interface that does not know it treats it like no value: no sign, and part of `not-phone` |
| Photos in lists and details | `source`, `kind`, `placeholder`. Missing means empty |

`photo-source` stands for all of these. Without it, the interface shows neither the filter nor the actions, and the app does not mark photos from before.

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
| `waitsFor` | Why it waits, or `null`: `wifi`, `server`, `permission`, `other-account`, `signed-out`, `other-server`, `month`, `not-connected`. `month` comes with part 6 |
| `projectGone` | The project was deleted. Photos go into the library, and the rule asks for a project |

An unknown value of `waitsFor` is shown as "Waits".

| Call of `ArcivaBackup` | Effect |
| --- | --- |
| `saveRule({id?, albums, project, title, mobileData, from})` | Makes a rule without `id`, changes it with one. Its albums leave the other rules. `project` can be an ID that the interface has just made. `projectExists: true` says that the server has it, so that the app does not create it again if the user deletes it before the first photo arrives. For a project that only the phone has, it is `false`, and the backup makes it with the title. Answers with `{id}` only, because the new status takes seconds with a large gallery |
| `allow({brief?})` | Asks for the photos. With `brief`, the answer is only `{permitted}` |
| `removeRule({id})` | Nothing is deleted on the phone or on the server |
| `confirmRules()` | Starts the rules on another server or account. Until then they wait with `not-connected` |
| `run({rule?})` | As today: tries failed files again. With `rule`, the first backup of it runs as a transfer that the user has started |
| `change({enabled, mobileData, albums})` | As today, for the first rule. `enabled: true` without rules makes one for the camera |
| `pick({project, title, mobileData})` | The picker of Android. The files wait in the queue of the backup, without `source`. Answer: `{files: 12}`, or `0` if the user went back |

The others answer with the new status, except `pick`. `ArcivaPhone.photos` gives each photo two more optional fields: `rule` and `waitsFor`.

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

`scope` is the empty text without a server, otherwise `<key of the server> <account>`. Times are milliseconds. Texts with JSON are written `…Json`.

| Table | Columns |
| --- | --- |
| `facts` | `scope`, `name`, `value`. Primary key: the first two |
| `photos` | `id` (primary key), `scope`, `state` (`here`, `gone`, `trashed`, `deleted`, `old`), `sha256`, `name`, `type`, `size`, `width`, `height`, `taken`, `added`, `album`, `kind`, `rule`, `replacedBy`, `onServer` (0 or 1) |
| `places` | `photo`, `volume`, `mediaId`, `folder`, `name`, `size`, `taken`, `version`. Primary key: `volume`, `mediaId`. A photo can have several |
| `projects` | `id` (primary key), `scope`, `title`, `dataJson`, `createdAt`, `updatedAt`, `confirmed` (0 or 1), `gone` (0 or 1) |
| `inProjects` | `project`, `photo`, `rating`, `label`, `flag`, `editsJson`, `addedAt`, `updatedAt`. Primary key: the first two |
| `changes` | `id` (primary key), `scope`, `kind`, `project`, `photo`, `dataJson`, `at`. All that waits for the server, also for photos of the server |

| Call | Effect |
| --- | --- |
| `run({steps: [{sql, values}]})` | All steps in one transaction, or none. Answer: `{results: [{rows: [...], changed: 1}]}`. Only `SELECT`, `INSERT`, `UPDATE`, `DELETE` and `WITH`, one statement each |
| `refresh()` | Compares the rows of the current scope with the gallery, for the albums of the rules. Finds moved files again, makes rows for new ones, marks missing ones as `gone`. Answer: `{added, gone, back, replaced, left}`. After 20 seconds it stops, and `left` says how many files are still to be read: call it again until that is 0. `gone` is certain only when `left` is 0, and after a new list of media of Android only with the second call |
| `checksum({ids})` | Reads the files and stores `sha256`. Answer: `{ids: {id: sha256}}` |
| `status()` | `{version, scope, photos, waiting, gone, broken}`. `broken`: a file that could not be read was put aside, and the library is new. `gone` leaves out photos that the server has |

- `loginMark({email})` answers `{mark}`: always the same text for the same email on this phone, however it was typed. The secret for it stays in the app. The interface keeps it as `login` in `facts`, and compares it.
- `run` fails with the code `refused` (not one of these statements), `full`, `storage` or `failed`.
- Rows are objects with the names of the columns. Long lists are read in pages.
- Android 8 has SQLite 3.18: no `ON CONFLICT … DO UPDATE`, no `RETURNING`, no window functions.
- `run` sees the rows of all scopes. The interface limits each statement to its scope, and keeps the library of another account hidden.
- One file of the gallery has one row in `places`, in the library that is used now. If another library is used again, `refresh()` finds its files again.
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
| `look` | A saved look, only without a server | `{name, adjustments}` |
| `marks`, `edits` | The outbox: changes that no library has taken over yet, also for photos of the server | As in `shared/saving/outbox.ts` |

- A photo, a project and a kind have one row, apart from `version`. After two photos have become one, there can be two: the later one counts.
- Marks that were set at different times are sent one after the other, the oldest first, because the server has one time for all marks of a photo.
- `facts` has the names `rules` (which rule leads to which project, to notice a change), `pairs`, `copied.at/<scope>` and `copied.project/<ID>` (when another library was copied into this one, and which project became which), and `take.…` during a copy.
- Without a server, `changes` is filled as well. So connecting one later sends everything.
- Dropped edits: the server clears its note when it gets edits, also if they are the same as before. So the interface sends the edits back that the server has. Empty ones would replace those of another device.
- If the photo is in no project on the server any more, no request clears the note `edits_pending`. The photo then gets no suggested X until it is edited again.

### Answers of the local library

`send()` asks the library first. Photos that only the phone has carry `on_phone: true` in lists and details, `source: "phone"`, and pictures below `/_phone/library/`.

- **Lists of both:** `cursor` stays the number of photos before the page. A list by date is merged by date. In a project sorted by "added", photos of the phone come first.
- **`phone_left_out: true`** in a page of the library: one of the filters is only for photos of the server.
- **Status 501** for what only a server can do with a photo of the phone. Suggestions and turning leave these photos out instead, as the server does with photos it cannot turn.
- **Status 503** if the ID of a photo is changing at this moment. The outbox tries again.
- **Whose login it is.** The app shows the account of last time before the server has answered. Until a new answer of `/auth/me` names this account, no change goes to the server, neither from the library nor from the outbox. If it names another one, the answer is 503.
- An old ID in a request is replaced by the present one.

**The same questions for both.** `backend/tests/fixtures/phone_library.json` has questions and the answers of the real server. `backend/tests/test_phone_library.py` asks the server, `frontend/src/shared/library/__tests__/answers.test.ts` the library. Both compare with this file. So no workflow needs Python and Node together, and a change on one side fails until the other follows. After a change of the server that is meant: `ARCIVA_RECORD=1 pytest tests/test_phone_library.py`. New questions are added to the file by hand, without an answer.
