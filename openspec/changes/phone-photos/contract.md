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
| `asset_id` | The ID that the phone gave the photo. A wish: the answer names the ID that counts, in the field it has today |
| `marks` | `{rating, color_label, flag, at}` for the photo in the project of the upload. `flag` is `picked`, `rejected` or `none`, `at` the time of the change. Without a project it is ignored. If the photo already has marks there, both are merged like the changes of two devices |
| `edits_follow` | `true` sets `assets.edits_pending`. The first edits that are saved for the photo, in any project, clear it. Also if they are empty |

- Same `asset_id` and same checksum again: the same photo and a new token.
- `asset_id` is taken by another account, or by a photo with another checksum: a new ID. Nothing in the answer says why.
- The account has the checksum already: the ID of that photo.
- A photo in the trash or deleted for good behaves as today. The wish changes nothing about it.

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
| `refresh()` | Compares the rows of the current scope with the gallery, for the albums of the rules. Finds moved files again, makes rows for new ones, marks missing ones as `gone`. Answer: `{added, gone, back, replaced}` |
| `checksum({ids})` | Reads the files and stores `sha256`. Answer: `{ids: {id: sha256}}` |
| `status()` | `{version, scope, photos, waiting, gone}` |

Events: `photoId` with `{from, to}` after the ID of a photo has changed in all tables, and `changed` after the app itself has changed rows.

Pictures: `/_phone/library/<id>?size=256|512|1024|2048`, and `/_phone/library/<id>?pixels=<limit>` for the decoded photo, as JPEG and turned upright.
