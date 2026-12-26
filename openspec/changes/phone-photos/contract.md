# What the app, the interface and the server say to each other

For those who build parts 1 to 3 at the same time. [design.md](design.md) says why. If one side needs something else, change it here first.

## Server

| Request | Content |
| --- | --- |
| `GET /v1/features` | `{"features": ["photo-source", …]}`. An older server answers 404, which counts as an empty list. The names are in `backend/app/features.py` |
| Begin of an upload | New: `source`, only `"phone"` or missing. An older server ignores it |
| `POST /v1/uploads/from-phone` | `{"files": [{"asset_id", "sha256"}, …]}`, up to 1,000. Answer: `{"marked": 3}`. IDs of others, wrong checksums and `not-phone` are left out without an error |
| `PUT /v1/assets/source` | `{"asset_ids": […], "source": "phone" \| "not-phone" \| null}`. Answer: what each photo had before, `{"before": {"<id>": "phone" \| "not-phone" \| null}}`, for undo |
| Filter `source` | `"phone"` or `"not-phone"`. `not-phone` finds everything that is not `phone`, also photos without a value |
| Photos in lists and details | `source`, `kind`, `placeholder`. Missing means empty |

`photo-source` stands for all of these. Without it, the interface shows neither the filter nor the actions, and the app does not mark photos from before.

## App to interface

`ArcivaBackup.status` keeps all fields of today, so that nothing breaks: `enabled`, `mobileData`, `permitted`, `problem`, `completedAt`, `albums`, `photos`, `done`, `failed`, `running`, `sending`. They count all rules together, and `mobileData` is true if a rule allows it. New, all optional:

| Field | Content |
| --- | --- |
| `rules` | The rules, see below. **Missing means that the app knows no rules**, such as the one for iPhone. The interface then shows the backup as today |
| `albums[].rule` | ID of the rule that has the album |
| `uncovered` | Number of photos that no rule covers |
| `tooLarge` | `[{name, size}]`, files over the limit of the server. They are not in `failed` |
| `limitBytes` | The limit of the server for one file |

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
| `saveRule({id?, albums, project, title, mobileData, from})` | Makes a rule without `id`, changes it with one. Its albums leave the other rules. `project` can be an ID that the interface has just made. `projectExists: true` says that the server has it, so that the app does not create it again if the user deletes it before the first photo arrives |
| `removeRule({id})` | Nothing is deleted on the phone or on the server |
| `confirmRules()` | Starts the rules on another server or account. Until then they wait with `not-connected` |
| `run({rule?})` | As today: tries failed files again. With `rule`, the first backup of it runs as a transfer that the user has started |
| `change({enabled, mobileData, albums})` | As today, for the first rule. `enabled: true` without rules makes one for the camera |
| `pick({project, title, mobileData})` | The picker of Android. The files wait in the queue of the backup, without `source`. Answer: `{files: 12}`, or `0` if the user went back |

All answer with the new status, except `pick`. `ArcivaPhone.photos` gives each photo two more optional fields: `rule` and `waitsFor`.

## Part 4: the local library

### Server, feature `phone-ids`

All ways to begin an upload take these optional fields. An older server ignores them.

| Field | Content |
| --- | --- |
| `asset_id` | The ID that the phone gave the photo. A wish: the server names the ID that counts, see below |
| `marks` | `{rating, color_label, flag, at}` for the photo in the project of the upload. `flag` is `picked`, `rejected` or `none`, `at` the time of the change. Without a project it is ignored. If the photo already has marks there, both are merged like the changes of two devices |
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

- `run` fails with the code `refused` (not one of these statements), `full`, `storage` or `failed`.
- Rows are objects with the names of the columns. Long lists are read in pages.
- Android 8 has SQLite 3.18: no `ON CONFLICT … DO UPDATE`, no `RETURNING`, no window functions.
- `run` sees the rows of all scopes. The interface limits each statement to its scope, and keeps the library of another account hidden.
- One file of the gallery has one row in `places`, in the library that is used now. If another library is used again, `refresh()` finds its files again.
- If the server names an ID that a photo of another scope has, the row keeps its own ID.
- After `photoId`, the interface writes nothing with the old ID. A list in `dataJson` can name a photo twice after two rows became one.
- `album` is the ID of the album, as in the rules.

Events: `photoId` with `{from, to}` after the ID of a photo has changed in all tables, and `changed` after the app itself has changed rows.

Pictures: `/_phone/library/<id>?size=256|512|1024|2048`, and `/_phone/library/<id>?pixels=<limit>` for the decoded photo, as JPEG and turned upright.
