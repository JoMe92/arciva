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
| `saveRule({id?, albums, project, title, mobileData, from})` | Makes a rule without `id`, changes it with one. Its albums leave the other rules. `project` can be an ID that the interface has just made |
| `removeRule({id})` | Nothing is deleted on the phone or on the server |
| `confirmRules()` | Starts the rules on another server or account. Until then they wait with `not-connected` |
| `run({rule?})` | As today: tries failed files again. With `rule`, the first backup of it runs as a transfer that the user has started |
| `change({enabled, mobileData, albums})` | As today, for the first rule. `enabled: true` without rules makes one for the camera |
| `pick({project, title, mobileData})` | The picker of Android. The files wait in the queue of the backup, without `source`. Answer: `{files: 12}`, or `0` if the user went back |

All answer with the new status, except `pick`. `ArcivaPhone.photos` gives each photo two more optional fields: `rule` and `waitsFor`.
