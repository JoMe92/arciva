# HTTP API

The web app uses this API, and you can use it in scripts. A server with `APP_ENV=dev` describes every request and response at `/docs`, and as OpenAPI at `/openapi.json`. This page gives the overview.

> Arciva is in alpha: paths and fields can change with any release.

## Log in

The API uses a session cookie, `arciva_session` or, over HTTPS, `__Host-arciva_session`, which is valid for 14 days without use, and for 90 days at most.

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","password":"…"}' http://localhost:8000/auth/login
curl -b cookies.txt http://localhost:8000/v1/projects
```

Without a valid session, the answer is 401. After 10 wrong passwords for an account in a minute, or 30 from one address, it is 429. If the account has a second factor, the answer is 428, and the same request needs its `code` as well. Everybody only sees their own data.

Changes with an `Origin` that is neither the server itself nor in `ALLOWED_ORIGINS` get 403. Scripts that send no `Origin` are not affected.

A server without `ALLOWED_HOSTS` answers 421 to a script that uses a public name, until a browser has opened this name over HTTPS or the script sends a session. A program of your own can send the header `Sec-Arciva-Client`, which no page in a browser can.

Values outside of what a list or text can have get 422: a `cursor` or `limit` above 1,000,000,000, a `since` outside of the years 1900 to 9000, or a project title that is empty or longer than 200 characters.

| Request | Purpose |
| --- | --- |
| `GET /auth/signup` | Is the first account still to be created, and does it need the setup code? |
| `POST /auth/signup` | Create the first account |
| `POST /auth/login`, `POST /auth/logout` | Start and end a session |
| `POST /auth/password` | Change the password |
| `GET /auth/me` | The current account, how many new devices it has, and whether it shows the tools for film |
| `PATCH /auth/me` | Show or hide the tools for film, with `analog_tools` |
| `GET /auth/devices`, `DELETE /auth/devices/{id}` | Where the account is logged in, and log out one of them |
| `POST /auth/devices:seen` | With `ids` of the new devices seen in the list, confirms them only if they still match and there are no other login changes (otherwise 409). Without a body, confirms the whole message. |
| `POST /auth/devices:log-out-others` | Log out all other devices |
| `POST /auth/second-factor`, `PUT /auth/second-factor` | A secret for the authenticator app, then turn it on with the first code |
| `POST /auth/second-factor:remove` | Turn it off |
| `GET /auth/events` | What happened to the account. The owner sees all accounts with `everybody=true`. |

Only for the owner, and changes need `own_password`:

| Request | Purpose |
| --- | --- |
| `GET`, `POST /auth/accounts` | List, add |
| `POST /auth/accounts/{id}/lock`, `/password`, `/delete` | Lock or unlock, set a new password, delete with all photos |

## Updates and owner questions

| Request | Purpose |
| --- | --- |
| `GET`, `PUT /v1/settings/updates` | Owner only. Read or change consent. Includes the newer version, release URL, target and package size when available. `pending` means the package is missing, `failed` that the check failed |
| `POST /v1/settings/updates/check` | Owner only. Check again if enabled, bypassing the daily cache |
| `GET /v1/settings/updates/android` | Any signed-in account. Latest published Android package version or null, using the same consent and daily check |
| `POST /v1/settings/updates/download`, `GET /v1/settings/updates/progress`, `POST /v1/settings/updates/install` | Owner in the local desktop window only, with `X-Arciva-Window`. Both posts take `{version}`. Download checks the package before returning 204. Progress gives bytes received. Install confirms shutdown for that prepared version |
| `GET /v1/settings/questions` | What the owner has not decided yet, and folders that other accounts of a Windows computer can open. Only for the owner |

## Projects

| Request | Purpose |
| --- | --- |
| `GET`, `POST /v1/projects` | List, create. A device can choose the `id`, and send the same project again if the answer got lost |
| `GET`, `PATCH`, `DELETE /v1/projects/{id}` | Read, change, delete. Deleting needs `confirm_title`; `delete_assets` moves the photos to the trash. |
| `GET /v1/projects/{id}/backup.zip` | The project with its photos and edits as one file. An interrupted download can continue. |
| `POST /v1/projects/backups` | Make a new project of such a file, which is the body |
| `GET /v1/projects/{id}/assets` | Photos with ratings and edits |
| `GET /v1/projects/{id}/assets/changes?since=` | Only the photos that are new or changed |
| `GET /v1/projects/{id}/assets/order` | Only the order of the photos |
| `POST /v1/projects/{id}/assets:link` | Add photos from the library |
| `POST /v1/projects/{id}/assets:remove`, `assets:restore` | Take photos out, and undo it |
| `POST /v1/projects/{id}/assets:turn` | Turn photos |
| `POST /v1/projects/{id}/assets/interactions:apply` | Set stars, label, pick, reject |
| `PATCH /v1/projects/{id}/assets/{asset_id}/quick-fix` | Save the edits |
| `POST /v1/projects/{id}/assets/quick-fix:batch` | Save the edits of many photos at once. Photos that cannot take theirs are named in `refused` |
| `POST /v1/projects/{id}/assets/suggested-adjustments` | Automatic corrections |
| `POST /v1/projects/{id}/assets/film-analysis` | Values that develop scans of film, and where the picture is. Nothing is saved |
| `PUT /v1/projects/{id}/assets/{asset_id}/preview` | Choose the cover |

## Upload

| Request | Purpose |
| --- | --- |
| `POST /v1/uploads/check` | Which of up to 1000 files the account has. Takes `checksums` (SHA-256, lowercase hex), answers with a `state` for each: `new`, `present`, `trashed` or `deleted`. |
| `POST /v1/projects/{id}/uploads/init` | Announce a file for a project |
| `POST /v1/uploads/init` | Announce a file for the library. Both take the `folder` of the file, its `sha256`, and the `source`: `phone` from the backup of a phone, `not-phone` if it is from a memory card or drive, or `unknown`. Without it, a file from the app is `unknown`, also if its page sends it (`ArcivaApp` in the `User-Agent`), and any other file has no source. If the answer says `known`, the account has the file: skip the bytes and complete it. |
| `POST /v1/uploads/begin` | Announce up to 50 `files` at once, with an optional `project_id`. For large imports. The answer has for each file, in the same order, either an `upload` as above, the `existing_id` of the photo if the account has the file (then nothing is left to do), or an `error` with its `status`: 413 if the file is too large, 507 if there is no space left for it. If there is none for any of them, the whole answer is 507. A file whose earlier upload was given up goes on with the same photo. |
| `POST /v1/uploads/left` | The page that announced these files closes and does not send them any more. Takes up to 200 `asset_ids`. Their photos then have `NOT_UPLOADED` among their `metadata_warnings`, otherwise ten minutes after they were announced. |
| `PUT /v1/uploads/{asset_id}` | Send the bytes, with the header `X-Upload-Token`. With `Upload-Finish: true`, the processing starts at once, and `complete` below is not needed. With `Upload-Offset`, the body is the part from there on, and the answer says whether the file is `complete`. |
| `GET /v1/uploads/{asset_id}` | How many bytes were `received`, to go on after a break. Same header. |
| `POST /v1/uploads/{asset_id}/from-window` | Only for the window of the desktop application: the server copies the file from a folder that was chosen there, see below. Takes `folder`, `path`, `offset`, `length` and `finish`, and answers like `PUT`. Same header. |
| `POST /v1/uploads/complete` | Start the processing |
| `POST /v1/uploads/from-phone` | Mark up to 1000 `files`, each with `asset_id` and `sha256`, as photos of a phone, for those that an earlier version of the app backed up. Answers with the number that was `marked` now. Leaves out photos of others, wrong checksums and photos that a user unmarked. `seen` takes up to 1000 checksums of files in the gallery that the app did not send itself: of these, only photos of `unknown` origin are marked |

All three ways to announce a file also take what a phone knows about its photo:

| Field | Meaning |
| --- | --- |
| `asset_id` | The ID that the phone gave the photo. It is a wish: use the `asset_id` or `existing_id` of the answer. With the same ID, `sha256` and size again, the upload goes on, and only the new token is valid. If the ID is taken otherwise, the photo gets a new one, and the answer does not say why. If the answer says `known`, its `asset_id` is only for this upload, and `complete` answers with the ID of the photo. |
| `marks` | `rating`, `color_label`, `flag` (`picked`, `rejected` or `none`) and `at`, the time of the change with its time zone. For the project of the upload, and ignored without one. If the photo has marks there already, both are merged as with `/v1/device-changes`. |
| `edits_follow` | `true` if the phone sends edits when the upload is complete. The server remembers it until the first edits for the photo are saved, in any project, also empty ones. |

The window of the desktop application chooses and reads folders with these routes. A server answers them with 409, and everybody but the window on this computer gets 403. A chosen folder belongs to the account that chose it, until the application closes. Paths begin below it, and nothing outside of it can be reached, also not through links.

| Route | Purpose |
| --- | --- |
| `POST /v1/window-folders` | Opens the dialog of the system, and answers when it is closed: `id` and `name` of the folder, or both `null`. Needs the key of the window in `X-Arciva-Window`, which it gets when it opens, so that a page in a browser cannot open dialogs. |
| `POST /v1/window-folders/content` | The files and folders directly in `path` |
| `POST /v1/window-folders/checksum` | The SHA-256 of a file |
| `GET /v1/window-folders/download` | A file, for the tiles before the import |

Open uploads survive a restart of the API. They are deleted a day after the last bytes arrived. The API must still run as a single process.

`PUT` answers with 409 if the offset is not where the file ends, 413 if the file is too large, 422 if it does not have the announced checksum, and 507 if the disk or the account is full.

## Moving from another app

| Request | Purpose |
| --- | --- |
| `POST /v1/moves/catalogs?name=` | Send a catalog of Lightroom Classic or Capture One as the body. It is read in the background. |
| `GET /v1/moves`, `GET /v1/moves/{id}` | The state (`reading`, `ready`, `failed`) and what is in the catalog |
| `POST /v1/moves/{id}/match` | Which photos of the catalog belong to up to 1000 paths |
| `PUT /v1/moves/uploads/{asset_id}` | What another app knows about a photo: its entry in a catalog, or the text of XMP and JSON files. Between sending the bytes and `complete`. |
| `DELETE /v1/moves/{id}` | Forget a catalog. Its photos stay. |

The catalog file is deleted once it is read, and its entries after 90 days. Ratings, projects and edits are applied when the photo has been processed, see `backend/app/services/moving/`.

## Photos

| Request | Purpose |
| --- | --- |
| `GET /v1/assets/{id}` | Details and metadata |
| `PUT /v1/assets/source` | Set the `source` of `asset_ids` by hand: `phone`, `not-phone` or `null`. Answers with what each had `before`, to take it back. `unknown` is a photo that could be from a phone, but nobody can tell: a restored backup did not know it, or an earlier app sent it |
| `GET /v1/assets/kinds` | How many photos of a phone are `unsorted`, because they came before there were kinds, and whether documents can be found (`finds_documents`) |
| `POST /v1/assets/kinds` | Sort these photos in the background |
| `PUT /v1/assets/kinds` | Set the `kind` of phone photos by hand: `photo`, `screenshot`, `document`, `note` or `received`, or `null` to let the server find it out again. Answers with the kind that each had `before`, and who said it (`by`). To take a change back, send who had said it before (`by`: `ai` or `user`), so that it does not count as a new answer of the user |
| `PUT /v1/assets/keep` | Keep phone photos (`keep`: true or false), so that nothing suggests to delete them. Counts for both files of a RAW and JPEG pair. Answers with the IDs that `changed` |
| `GET /v1/assets/sort-out` | Number and size of all phone photos, of those `suggested` for deletion, of each kind, and of those of `unknown` origin |
| `GET /v1/assets/{id}/projects` | The projects that use the photo |
| `GET /v1/assets/{id}/thumbs/256` | Small preview |
| `GET /v1/assets/{id}/preview` | Large preview |
| `GET /v1/assets/{id}/derivatives/{variant}` | A preview by name |
| `GET /v1/assets/{id}/video` | The original of a video, also in parts |
| `POST /v1/assets/{id}/region` | A sharp part of the full photo, with edits, for zooming |
| `POST /v1/assets/{id}/edit-images` | Keep a PNG for a mask or a repair, returns its name |
| `GET /v1/assets/{id}/edit-images/{name}` | Such an image |
| `POST /v1/assets/{id}/objects` | Find the object at some points, for devices that cannot do it |
| `POST /v1/assets/{id}/portrait-masks` | Suggest areas of a portrait in the upright preview, without saving them |
| `POST /v1/assets/{id}/dust` | Find the dust on the sensor, as repairs that cover it |
| `POST /v1/assets/{id}/selections` | Make an exact mask from rough places: `sky`, `object`, `outline` or `brush` |
| `POST /v1/assets/{id}/mask-view` | The photo with a mask in red and a grid, `X-Covered` has its share |
| `POST /v1/edit-tools/fill` | Fill the transparent places of a PNG, for devices that cannot do it |
| `POST /v1/assets/{id}/objects/prepare` | Look at a photo before the first object is chosen in it, so that it is found fast |
| `GET /v1/edit-models/{name}` | A model for devices that can |
| `GET /v1/assets/{id}/profiles` | Camera profiles for a RAW photo. `check=false` answers before the file is read. `selected={profile}` also includes a known profile copied from another maker |
| `GET /v1/assets/{id}/developed/{profile}/{size}` | A RAW photo with a profile, as `preview` or `thumb` |
| `POST /v1/assets/{id}/reprocess` | Process the photo again, for example a RAW photo that an older version imported |

A photo has one of these states: `UPLOADING`, `QUEUED`, `PROCESSING`, `READY`, `DUPLICATE`, `MISSING_SOURCE`, `ERROR`.

### Portrait masks

Send an empty POST for a photo of the current account. The response has a `people` array with up to six entries from left to right, empty if no face was found. Each entry has a `box` (left, top, width and height of the face as fractions of the photo) and `parts`. Each part has a `kind` (`face`, `eyes`, `brows`, `lips`, `hair` or `clothing`) and a `png` (base64 grayscale, white inside, covering the whole preview before cropping). Only areas found are included. Send the decoded PNGs of the chosen areas to `edit-images` to get names for ordinary image masks.

The answer has `Cache-Control: no-store`. A missing or inaccessible preview gives 404, an unreadable one 422 and an unavailable model 503.

## Library, looks and trash

The filter `source` is `phone` for photos that the backup of a phone sent, or `not-phone` for all others. `unknown` shows those of the others that could be from a phone. `phone:document` and the like show one kind of phone photos. `no-screenshots-or-documents` shows all photos except the screenshots and documents of a phone. It is one of the `filters` of the lists, a parameter of `facets`, `places`, `similar` and `alike`, and in the body of `/v1/ai/search`. With the filter `reader: "assistant"`, `search` does not find a photo by a text that the assistant may not read.

With `aiDiscards`, the lists only show phone photos that the AI suggests to delete.

For `mode=all` with at least 5,101 files, newest first, no filters and pairs shown separately, the first page can include `window_revision`. Continue with `next_cursor` as before or use this revision for direct jumps. The revision belongs to this account and order. The server checks it before and after each window. On 409 discard old positions and ask again for the first page. A changed order needs new positions even when the total stayed the same.

For a selection across missing rows the browser can resolve up to 256 photos with one window covering the range. For a longer range or Select all it requests the complete compact list with the same `revision` and no cursor. In both cases it checks the IDs at overlapping positions. A conflict stops the selection. Existing actions take the resolved IDs and keep their limits.

| Request | Purpose |
| --- | --- |
| `GET /v1/image-hub/assets` | Search and filter the library, at most 5000 photos for each request. `sort`: `newest`, `oldest`, `added` or `name` |
| `GET /v1/image-hub/assets/window` | With `mode=all`, `revision` and zero-based `at` or a photo ID in `around`. Returns `start`, `total`, `revision`, up to `limit` photos (128 by default, at most 256) and the position of the named photo. With `overview=true`, also the date every `stride` photos and the last date for the handle |
| `GET /v1/image-hub/assets/compact` | All photos of the same list from `cursor` on, with only ID, time, kind and pair as packed numbers. For lists of more than 5000 photos; `assets` with the filter `ids` has the details |
| `GET /v1/image-hub/changes?since=` | IDs of the photos that changed, how many are still being processed or developed, and the answers of `/v1/processing` and `/v1/ai`. Open pages only ask for this regularly |
| `POST /v1/device-changes` | Changes that a device made without a connection, see [below](#changes-made-without-a-connection) |
| `GET /v1/image-hub/facets`, `projects`, `matches` | Values for the filters, projects, positions of the results |
| `GET /v1/image-hub/folders` | Folders the photos were imported from, with their number |
| `GET /v1/image-hub/asset-status` | Progress of the processing |
| `GET /v1/backup`, `POST /v1/backup` | The last [backup](../backup.md) of the database, and making one now. Only for the owner |
| `GET /v1/helpers`, `POST /v1/helpers/code`, `PATCH`, `DELETE /v1/helpers/{id}` | [Computers that help](../helpers.md): their state and work, a code to connect one, changing and removing it. Only for the owner |
| `POST /v1/helpers/{id}/wake` | Wakes one that sleeps. Answers before it is known whether that works |
| `PUT /v1/helpers/settings`, `POST /v1/helpers/try-again` | Whether the server works as well while others help, and begin failed work once more. Only for the owner |
| `GET`, `POST`, `PATCH`, `DELETE /v1/helping` | This computer as a helper of another Arciva: its state, connecting, pause, hours and graphics card. Only in the desktop application |
| `GET /v1/processing` | Whether a worker is running that processes imported photos, how many photos of the user wait, and which ones were damaged lately, with the reasons and their projects |
| `GET`, `PUT /v1/settings/pairs` | Whether RAW and JPEG of a shot are one photo, in the library and in all projects |
| `GET /v1/image-hub/places` | Where photos were taken, with their number. The filter `area` finds the photos |
| `GET /v1/image-hub/similar` | Groups of similar photos found so far. The worker compares in the background: `compared` of `photos` are done |
| `POST /v1/image-hub/similar/keep` | All photos of a group stay, so it is not shown again. `kept: false` brings it back |
| `GET`, `PUT /v1/settings/image-hub` | What a photo gets when it is added to another project, as `metadata_inheritance` |
| `GET`, `PUT /v1/recognition` | State of the recognition, turn things and people on or off. What is turned off is deleted. |
| `POST`, `DELETE /v1/recognition/photos` | Look at photos from before, or stop with those that wait |
| `GET`, `POST /v1/assets/{id}/things` | People, animals and things in a photo, or mark one by hand |
| `GET /v1/assets/{id}/alike` | Photos that look like this one, the closest first |
| `GET /v1/things/{id}/matches`, `picture` | Where else it is, and the part of the photo that shows it |
| `POST /v1/things/{id}/same`, `wrong` | Which others are the same or not, or that a name is wrong |
| `PUT /v1/things/{id}/name`, `DELETE /v1/things/{id}` | Give it a name, or remove it |
| `GET /v1/subjects/{id}/photos`, `POST /v1/subjects/{id}/answers` | All photos of somebody, the least certain first, and which of them are right or wrong |
| `GET /v1/subjects/unknown`, `PUT /v1/things/name` | Clear faces that belong to nobody, and one name for several |
| `GET /v1/subjects/questions`, `POST /v1/subjects/{id}/merge` | Groups that may be the same person, and that they are |
| `GET /v1/subjects`, `PATCH`, `DELETE /v1/subjects/{id}` | Everybody and everything with a name or in a group. The filters `things` (kinds) and `subjects` find the photos. |
| `POST /v1/image-hub/assets:turn`, `assets:date`, `assets:place`, `assets:texts`, `assets:film` | Turn photos, change the capture date, the place, title, caption, keywords and copyright, or the data of the film |
| `GET /v1/image-hub/film-data` | What was entered for other photos on film, the most frequent first |
| `GET /v1/image-hub/originals`, `originals.zip` | Size of all originals, and their download. An interrupted download can continue. |
| `GET`, `PUT /v1/projects/{id}/stacks`, `POST /v1/projects/{id}/stacks:dissolve` | Stacks of a project. Each answers with all stacks |
| `POST /v1/projects/{id}/merges:preview`, `POST /v1/projects/{id}/merges` | Merge photos to HDR or a panorama: a small JPEG of the result, or a new photo that the worker makes |
| `GET`, `PUT /v1/smart-albums`, `DELETE /v1/smart-albums/{id}` | Saved filters of the library |
| `GET`, `POST /v1/galleries`, `PUT`, `DELETE /v1/galleries/{id}` | Galleries that are shared by link |
| `GET /v1/shared/{token}`, `…/photos/{number}/{thumb, preview, download}` | What visitors of a gallery see, **without a login**. The same on the [gallery host](../gallery-host.md) |
| `GET /v1/shared/{token}/download` | All photos as ZIP, or those in `numbers`, such as `1,4,7`, if the owner offers downloads. Up to 30 in an hour. 409 while photos are still added |
| `GET /v1/galleries/{id}`, `POST …/seen`, `POST …/refresh` | Shared photos and reviews. Send `seen?revision=N` with the displayed `feedback_revision` to acknowledge only that revision. The selection GET has no side effects. The separate `refresh` action renders the latest edits. |
| `GET /v1/galleries/feedback/list` | Owner’s gallery IDs, visitors, news, `feedback_revision` and `feedback_checked_at`. An optional `project_id` limits the list to shared photos in this project. With `fresh=true` a background check is requested. |
| `POST /v1/galleries/{id}/sync` | Wait for a validated snapshot from the host. A local gallery needs no transfer. Read the updated summary or detail after 204. A host error returns 502 and preserves the previous snapshot. |
| `GET /v1/galleries/asset/{asset_id}` | Summaries for one visible asset, including one review per visitor and numbered gallery photo. |
| `GET /v1/galleries/project/{project_id}` | For photos still in this project, the asset ID, whether a visitor chose the photo, the number of open visitor comments and the IDs of galleries with photo comments. With `reviews=true`, also includes ratings without comments and counts of open and completed requests with and without a mark per visitor. The owner reads the text in the gallery detail. A shaped comment there includes the `frame` of its copy, or `null` if unknown. |
| `POST /v1/galleries/{id}/publish` | Move a gallery of this server to the [gallery host](../gallery-host.md). It gets a new link. What visitors said before stays, with `earlier: true`. `password` is only needed if `password_again` is true |
| `POST /v1/galleries/{id}/photos`, `DELETE …/photos/{number}`, `GET …/photos/{number}/{thumb, preview}` | Add and remove photos, and the copies that visitors see, for the owner also after the link has ended |
| `POST /v1/galleries/{id}/comments`, `PUT`, `DELETE …/comments/{id}`, `POST …/visitors/{id}/reopen` | Answers of the owner. The IDs of comments and visitors at this server are negative |
| `GET`, `PUT`, `DELETE /v1/gallery-host`, `POST /v1/gallery-host/fly` | Connection to the gallery host, only for the owner of the server |
| `GET /v1/gallery-host/image` | Whether Fly.io can load the image for a new gallery host. Only for the owner |
| `POST /v1/gallery-host/need`, `GET …/space` | About how much a gallery of these photos needs, and what is free. Empty values: the gallery host does not say it |
| `PUT /v1/gallery-host/limit`, `POST …/fly/storage` | Limit of traffic for one day, and more storage at Fly.io, which needs `price_accepted`. Only for the owner |
| `GET /v1/galleries/{id}/selection`, `POST …/selection/reopen` | What visitors chose, and let them change it again after they have sent it |
| `PUT /v1/shared/{token}/me` | Visitors say their name. A cookie then knows them. Without it, the rest answers 401 |
| `PUT /v1/shared/{token}/marks/{number}`, `POST …/send` | Visitors choose a photo or give it stars, and finish their selection. 403 if the owner did not ask for it, 409 after it was sent. For a single photo, send the displayed `version` with marks and photo comments. A stale copy returns 412 and the input is not applied |
| `PUT /v1/shared/{token}/marks` | Choose up to 2000 photos at once, with `numbers` and `chosen`. Their stars stay. 404 if one of them is not there, and then nothing changes |
| `POST /v1/shared/{token}/comments`, `DELETE …/comments/{id}` | Visitors write about a photo or the gallery, and take it back |
| `POST /v1/shared/{token}/visit` | Enter the password of a gallery. Without it, the answer is 403. |
| `GET`, `PUT /v1/looks`, `PATCH`, `DELETE /v1/looks/{id}` | Own looks. `PUT` replaces the one of the same name, `PATCH` changes `name`, `category` (the group, may be empty) and `adjustments`. 409 if the name is taken, also if only capital letters differ |
| `GET`, `POST /v1/layer-presets`, `PATCH`, `DELETE /v1/layer-presets/{id}` | Own templates for layers in their order: `name`, `opacity`, `adjustments`, `start`, `mask` and `brush`, or a `group` of 2 to 16 such layers. Parts of a mask that were painted or found are left out. `PATCH` with `position` moves one. 409 if the name is taken |
| `GET`, `PUT /v1/projects/{id}/assets/{id}/versions`, `DELETE …/versions/{id}` | Versions of the edits of a photo in a project |
| `GET`, `POST /v1/trash` | List the trash, move photos there |
| `POST /v1/trash/restore`, `/v1/trash/delete` | Restore, delete for good |

### Changes made without a connection

A device gets changes with `GET /v1/image-hub/changes` and `GET /v1/projects/{id}/assets/changes`. It sends its own with `POST /v1/device-changes`, at most 200 photos for each request:

```json
{
  "device": "Pixel 8",
  "sent_at": "2026-05-02T18:00:00Z",
  "photos": [{
    "project_id": "…",
    "asset_id": "…",
    "marks": {
      "changed_at": "2026-05-02T14:00:00Z",
      "base": { "rating": 0 },
      "now": { "rating": 4 }
    },
    "edits": {
      "changed_at": "2026-05-02T14:05:00Z",
      "base": null,
      "now": { "exposure": { "exposure": 0.5 } },
      "turn": 0
    }
  }]
}
```

- `base` is what the device got from the server before its change. If the server still has it, the change is saved.
- Otherwise the later change counts. Edits that lose become a version of the photo, and the answer has its name as `version`.
- `marks` are `rating`, `color_label` and `flag` (`none`, `picked`, `rejected`). Send only what the user changed.
- `sent_at` is the time on the device now. It corrects a wrong clock.
- `turn` is the `turn` of the photo in the list of the project when it was edited.
- `result` is `saved`, `gone` (not in the project any more) or `images_missing`. In that case nothing was changed: upload the `images` with `POST /v1/assets/{id}/edit-images`, and send the photo again.
- The same request can be sent again.

## Color profiles and lookup tables

| Request | Purpose |
| --- | --- |
| `POST /v1/assets/{id}/color-chart` | Find a ColorChecker Classic in a photo and read it. Takes `corners` (from 0 to 1, clockwise from dark skin) if it is known where the chart is, `closer` for small ones, `edition` (`current` or `before2014`), and as `role` either `camera` for what the sensor saw or `picture` for the finished picture. Answers with the patches, the calculated calibration, warnings, or why there is no chart (`miss`). Nothing is saved |
| `GET`, `POST /v1/color-profiles`, `PATCH`, `DELETE /v1/color-profiles/{id}` | List, save, change and delete calibrations and film profiles. Photos keep the values they were given |
| `POST /v1/color-profiles/film:fit` | Calculate a film profile from pairs of charts. Nothing is saved |
| `GET /v1/color-profiles/{id}/file?format=` | Download as `cube` (finished pictures), `footage` (ACEScct) or `dcp` (calibrations) |
| `POST /v1/color-profiles/{id}/lookup-table` | Make a lookup table of a film profile |
| `GET /v1/lookup-tables`, `POST /v1/lookup-tables?name=` | List them, import a `.cube`, `.3dl` or HaldCLUT file (the body is the file) |
| `POST /v1/lookup-tables/of-edits` | Make one of the tones and colors of edits |
| `PATCH`, `DELETE /v1/lookup-tables/{id}`, `GET /v1/lookup-tables/{id}/file` | Rename, delete, download as `.cube` |
| `GET /v1/lookup-tables/content/{sha256}` | The numbers of a table that edits refer to, as 32 bit floats |

Each built-in camera profile has an ID for its rendering. The `profiles` response lists the current ID and can include a `previous` object with the earlier `id`, `description` and `measured` flag. Keep the saved ID when opening, copying or exporting edits. For instance, `fujifilm-astia` and `fujifilm-astia-v2` produce different colours.

The edits of a photo (`quick_fix`) contain the built-in `profile` ID or the values of `ownProfile` (id, name, look), `calibration` (id, name, lights), `neutral`, and `lut` (`externalId` is the SHA-256 of the table, `name`, `intensity`). `GET /v1/assets/{id}/developed/…?values=` shows a RAW photo with the first four.

`look` is a look over the photo's own light and color: `id` and `name` only say which one it is, `strength` goes from 0 to 1, and `adjustments` has the values of a layer and `lut`, `grain` and `vignette`. `geometry.corners` are the four places of the upright photo that become its corners, and `geometry.guides` says how they were found. `grain.profile` chooses grain that behaves like film.

A request that saves edits replaces all of them, except for `film`, `layers`, `retouch`, `lut`, `look`, `ownProfile`, `calibration` and `neutral`. These stay if they are missing, because a page from before an update does not know them; send `null` to remove one. If `look` is missing, the corners, guides and the profile of the grain stay as well.

## Drafts

Collages, posts, photo books and films made of photos. `/docs` on a development server shows the format of the document.

| Request | Purpose |
| --- | --- |
| `GET`, `POST /v1/creations` | List the drafts with their first page and the `project_title`, save a new one. `GET` with `project_id` lists the drafts of one project. In `POST` with `project_id`, the photos have the edits of this project if all of them are in it, otherwise those of the project they were added to last. |
| `GET`, `PUT`, `DELETE /v1/creations/{id}` | Open, change, move to the trash. `missing` names photos that are no longer in the library. `PUT` takes the `revision` that was opened, and answers 409 if another device saved meanwhile. |
| `POST /v1/creations/{id}/restore` | Take the deletion back, until `TRASH_RETENTION_DAYS` are over |
| `POST /v1/creations/{id}/exports` | Make the files. Takes `format` (JPEG, PNG, PDF, MP4) and, for one page only, its number as `page`. For pages in millimetres, `bleed` is more paper on each side for the print shop. Answers with the `job_id` of an [export job](export-service.md) |
| `GET`, `POST /v1/sounds` | List the music for films, add one. The file is the body of the request, its name is `name`. The same file again gives the music that is already there. |
| `GET /v1/sounds/{id}/file` | The file, also in parts |
| `DELETE /v1/sounds/{id}` | Delete the music. Films that use it cannot be exported until other music is chosen, or none. |
| `GET /v1/creations/font.ttf` | The font of the texts, without a login |

## Export

See [Export service](export-service.md).

## AI

All of these are limited to the account that asks. `/docs` on a development server shows the fields.

| Request | Effect |
| --- | --- |
| `GET`, `PUT /v1/ai` | State of the AI functions, including the selected `program_id` and available `programs` with installation status. To switch on, send `enabled: true`, `account` and the displayed `program` ID so a stale choice can be rejected |
| `POST /v1/ai/codex/sign-in` | With the displayed `account`, start a Codex device login or resume the pending one. Returns the attempt `id` and one-time `code` for `https://auth.openai.com/codex/device`. Do not cache or log the code. Leaves the program choice and activation unchanged |
| `GET`, `DELETE /v1/ai/codex/sign-in/{id}` | Whether this account still waits for the attempt, or stop waiting (204). An ended attempt can also mean failure. Check `signed_in` in the AI or search settings for success |
| `PUT /v1/ai/program` | Choose `program` (`claude` or `codex`) for photos and chat for the displayed `account` while AI is off. Returns the updated AI state. A different signed-in account, a missing program or active AI gives 409 |
| `PUT /v1/ai/phone` | Whether the AI may see the photos of a phone (`consent`): `no`, `yes`, or `photos` for all but screenshots and documents. `GET /v1/ai` has it as `phone`, and `phone_answered` says whether the user has answered at all. A photo that may not be sent also keeps its description on the server. With `account`, the ID of the account that the page shows, the answer is 409 if somebody else is logged in by now. `PUT /v1/ai` takes it as well |
| `POST /v1/ai/photos` | Analyze photos from before, or with `again` judge photos once more |
| `GET /v1/ai/photos/{id}` | The reasons of a suggested rating. For phone photos also `worth`: how much the owner would miss it in a year (`missed`, 0 to 100), why it could go, and whether it is `suggested` for deletion |
| `POST /v1/ai/search` | Search by meaning. The answer names the `conditions` read from the question, and `without` takes some of them back. The search goes on if the connection ends. The same question gets the answer of the running search, or the one from the last ten minutes. |
| `GET /v1/ai/suggestions`, `POST /v1/ai/notes` | Suggested ratings and picks of the photos in a project, and which could go (`discard`). Descriptions |
| `POST /v1/ai/ratings:accept`, `:take-back` | Use suggested ratings, undo it |
| `GET /v1/agent/chats` | All chats of the account, with those in the archive, the one used last first. `working` names the chat and the request the assistant works on. An account has one at a time. |
| `GET /v1/agent/chats/{id}/turns` | The newest 100 requests of a chat. `earlier` says how many it leaves out. |
| `PATCH /v1/agent/chats/{id}` | Rename a chat (`title`), put it into a project or none (`project_id`), move it to the archive or back (`archived`) |
| `DELETE /v1/agent/chats/{id}` | Delete a chat with its requests and example pictures. What it changed stays. 409 while the assistant works in it. |
| `GET`, `POST /v1/agent/turns` | The requests of the chat that was used last, and a new request. It names its chat with `chat_id`. An id that no chat has begins one, in the project of `context`, so the page chooses it. `context` says what the user sees: project, photo, selection, and the open `dialog` with its `part` and the `failure` it shows, never what is in its fields. Without one, the request goes to the chat that was used last. A request with the `id` of an earlier one is not started again, but answered with that one. The newest 30 answers of an account can be undone and continued; older ones have `undo: "expired"` and `old: true`. 409 while the assistant works, also in another chat. |
| `POST /v1/agent/pictures?chat_id=`, `GET /v1/agent/pictures/{id}` | An example picture for a request, as the body. It belongs to the chat, and is deleted with it. |
| `GET /v1/agent/turns/{id}/events` | Progress of an answer, as a stream |
| `POST /v1/agent/turns/{id}:stop`, `:decide`, `:undo` | Stop, answer a question (with the `id` of one of its `choices`, if there are any), undo an answer. A large one takes a while, and everything else in the chat is answered with 409 until then. |
| `POST /v1/agent/turns/{id}:continue` | Go on with the last answer of its chat after an interruption. Its `outcome` says what became of the photos, and `left` how many wait. |
| `GET`, `PATCH /v1/ai/search/settings` | How the search by meaning is prepared, and who answers it |
| `PUT`, `DELETE /v1/ai/search/key` | An own key for the service that compares texts. It is tried before it is saved, and stored encrypted |
| `POST /v1/image-hub/assets:find-turns` | Find photos that are not upright |

## Storage at home

The settings of a [storage at home](../home-storage.md). Only for the owner, except for `waiting`.

| Request | What it does |
| --- | --- |
| `GET /v1/home-storage` | The storages, their state, limits, and photos with a problem |
| `POST /v1/home-storage/code` | A code to connect one, or to replace one with `replaces`. Needs the password |
| `POST /v1/home-storage/{id}/confirm` | The six words are the same |
| `PATCH /v1/home-storage/{id}` | Gives it another name |
| `POST /v1/home-storage/{id}/check` | Reads all files there again and compares them |
| `DELETE /v1/home-storage/{id}` | Ends the connection. The files at home stay |
| `PUT /v1/home-storage/settings` | `only_at_home`: whether originals leave the server |
| `GET /v1/home-storage/waiting` | The photos of the account that are not at home yet |

`/v1/storage/*` is for the program at home. Each request is signed with its key as in RFC 9421, over method, path, query and content. A signature counts once and for some minutes. `POST /v1/storage/next` waits for the next order, which the server has signed. `POST /v1/storage/number` ends connecting: the storage shows the random number whose checksum it has sent with `/v1/storage/connect`, and the six words follow from it. The kinds are `store`, `read`, `move`, `note`, `put_aside`, `check`, `backup` and `export`. Files travel in pieces of 8 MB below `/v1/storage/orders/{id}/content`, and `/v1/storage/orders/{id}/done` tells the result. `/v1/storage/incoming` takes previews and data of photos that were copied into the folder at home. Its answers are signed as well. `POST /v1/storage/hello` tells the server that the storage is there, and `DELETE /v1/storage/me` ends the connection.

Requests that need an original that is only at home wait for it for up to 90 seconds. If the storage is away, they answer 503.

## Programs that help

`/v1/helper/*` is for the program on a [computer that helps](../helpers.md). `POST /v1/helper/connect` takes the code and answers with a token, which all other requests need. `hello` and `bye` tell that it comes and goes, and `DELETE /v1/helper/me` ends the connection. `POST /v1/helper/claim` asks for work. The files of this work are below `/v1/helper/work/{lease}/files/{name}`, `renew` keeps it for longer, and `finish` tells the result.

## Server

`GET`, `PUT /v1/network-access` opens the desktop application to other devices. Only the owner can change it, with the `scope` `tailscale` or `home`.

`GET`, `PUT /v1/database-place` tells the owner the folder of the database in the desktop application, and notes another `folder` for it. The next start of the window moves it there. Until then, it is the `next_folder`, and `null` cancels it. If the move failed, `problem` says why.

`GET /v1/processing` tells whether imported photos are being processed, and whether the originals can be reached. `GET /v1/processing/originals` tells the owner of the server the folder of the originals, and everybody whether it is connected, if the server has [a drive for them](../network-storage.md). Requests that need an original answer 503 while that drive is gone. If another server [has taken over](../backup.md) the drive, all changes below `/v1/` answer 409.

`GET /v1/storage-space` tells how full the disk with the photos is, and about how many more photos fit. The estimate rests on the latest 200 photos of the account with their previews, and leaves 1 GB free.

`GET /v1/features` names what the server can do, for apps that are newer than it. `client-feedback` enables versioned gallery feedback, per-visitor reviews and the `feedback` condition on library queries and smart albums. It accepts a gallery ID, a visitor ID within that gallery, `stars` (0 for any rating or 1–5 for an exact match), `chosen`, `comment` (any, open, done), `marked`, and an exact personal rating `mine` paired with `project`. All visitor conditions must hold for the same person on the same numbered copy. Comment conditions must hold for one comment.

`codex-sign-in` offers device login in the AI settings. `photo-source` stands for everything about the `source` of photos, `upload-sources` for `not-phone` and `unknown` in an upload, `photo-kinds` for their kinds, `phone-ai` for what the AI may see of a phone and suggests to delete, `phone-ids` for `asset_id`, `marks` and `edits_follow` of an upload, `library-order` for the parameter `sort` of the library, `gallery-deliveries` for `delivers_id` of a new gallery, and `gallery-host-again` for `existing` when a gallery host is set up at Fly.io.

`look-steps` stands for all of these in edits: a look as a step (`look`), `corners` and `guides` of `geometry`, everything of `grain` but `amount` and `size`, `aside` of `blackWhite`, and `preset` of a layer. It also stands for `category` and `over` of saved looks. A server without it leaves them out and answers that the edits are saved, so the app does not send them there. `backend/tests/fixtures/edit_fields.json` lists every field of the edits with the name that stands for it, and a test fails if one is missing.

`GET /health` answers without login. With a random number as `nonce`, the answer has the public key of the server as `identity` and a signature of the number as `proof`. The app for phones and the desktop application use this to recognise their server without HTTPS. The key follows from `SECRET_KEY`.

An account can have ten exports and galleries that are not finished. More are refused with 409. `/v1/settings/*` holds settings of the account.
