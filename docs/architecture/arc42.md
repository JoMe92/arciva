# Architecture overview

This page describes how Arciva is built today. The reasons for the main decisions are in the [decision records](adrs/README.md), and the binding behaviour is in [`openspec/specs`](../../openspec/specs).

## Goals

- Photographers manage and edit their photos in projects, on their own server.
- Originals are safe, and edits can be undone at any time.
- Browsing stays fast with thousands of photos on a Raspberry Pi 5, the reference machine.
- Phone and desktop are equally important.

## Overview

```mermaid
flowchart LR
  Browser["Browser<br/>React app, WASM renderer"] -->|HTTP, port 8000| API["app<br/>FastAPI, serves the web app"]
  API -->|jobs| Redis[(Redis)]
  Redis --> Worker["worker<br/>ARQ"]
  API --> DB[(PostgreSQL<br/>or SQLite)]
  Worker --> DB
  API --> Files[/"Media folder"/]
  Worker --> Files
  API --> Reader["Processes that read<br/>RAW, HEIC and videos"]
  Worker --> Reader
```

| Part | Task | Code |
| --- | --- | --- |
| **app** | API, login, uploads, exports, and delivery of the built web app | `backend/app/` |
| **worker** | Import, previews, search index, trash cleanup | `backend/worker/` |
| **Image pipeline** | Decoding, scaling, edits, encoding, merging photos (`align.rs`, `blend.rs`, `merge.rs`), comparison of similar photos. Rust, called from Python in both processes. | `native/` |
| **Readers** | LibRaw, libheif, FFmpeg and exiftool in processes without rights, each for one account, see [ADR-0011](adrs/ADR-0011-isolated-decoding.md) | `backend/app/decoding/`, `exiftool_guard.py`, `exiftool_windows.py` |
| **Web app** | User interface and live preview of edits | `frontend/` |
| **PostgreSQL** | All metadata. SQLite is the alternative for small or development setups. | `backend/app/models.py` |
| **Redis** | Queue between app and worker | |
| **Media folder** | All image files, in a normal file system. There is no object storage. | `backend/app/storage.py` |

`app` and `worker` run from the same image and must see the same media folder.

The [desktop application](../desktop.md) runs all of this in one process, with SQLite and without Redis (`backend/desktop/`, `backend/worker/local.py`).

## Data

| Table | Content |
| --- | --- |
| `users`, `user_sessions` | Accounts, second factor, and the devices that are logged in |
| `security_events` | Logins and changes of accounts, for 180 days |
| `projects` | Projects with client, description, tags, cover and archive state |
| `assets` | One row for each photo of an account: file, dates, camera, texts, state, trash |
| `asset_folders` | The folders a file was in when it was imported, and whether they are for exports |
| `project_assets` | Which photo is in which project |
| `asset_metadata_states` | Stars, label, pick, reject and edits, for each photo **in a project** |
| `project_asset_pairs` | RAW and JPEG files that belong together |
| `photo_merges` | From which photos an HDR photo or a panorama is made |
| `kept_similar` | Groups of similar photos that the user keeps |
| `derivatives` | Available previews |
| `edit_versions` | Edits of a photo in a project that were kept under a name |
| `looks` | Own looks, with their group |
| `layer_presets` | Own templates for layers |
| `color_profiles` | Own calibrations of cameras and profiles of films |
| `lookup_tables` | The names of the lookup tables of an account |
| `photo_looks` | What a photo looks like, as a few bytes, and the group of similar photos it belongs to |
| `smart_albums` | Saved filters of the library |
| `moves`, `move_photos` | Catalogs of other apps, and what they know about each photo |
| `arriving_records` | The same for a photo that is still being processed |
| `export_jobs` | Exports and their progress |
| `renderings`, `makings` | Photos of an export, films and merged photos while a helper could make them |
| `known_files` | Checksums of all files an account has or had, so that they are not sent again |
| `deleted_photos` | IDs of photos that were deleted for good or merged. No other photo gets them, also if a phone asks for one |
| `uploads` | Files that are still arriving |
| `creations` | Drafts: collages, books and films, with the position of every photo and text |
| `sounds` | Music for films, with title and length |
| `galleries` | Galleries that are shared by link, with the secret part of the link |
| `gallery_visitors`, `gallery_marks`, `gallery_comments` | Who looked at a gallery on this server, and what they chose, rated and wrote |
| `photo_analyses`, `photo_vectors`, `photo_words` | What the AI found in a photo, and what the search by meaning needs |
| `agent_turns`, `agent_orders`, `agent_order_photos` | The chat of the assistant, and its changes of many photos |
| `photo_scans`, `photo_things`, `thing_vectors`, `thing_refusals`, `subjects` | People, animals and things |
| `helpers`, `helper_work`, `leases` | Computers that help, how fast they are, and who works on which photo |
| `storage_agents`, `home_copies` | Storages at home, and which originals they have |
| `work_troubles`, `work_days` | Work that failed at first, and how much was done each day |
| `app_settings` | Settings of the server and of accounts |

```text
media/
  uploads/                       unfinished uploads
  originals/<account>/<year>/<month>/<file name>
                                 photos, and .xmp files for RAW ratings (or in ORIGINALS_DIR)
  moving/                        originals that are on their way to another month
  derivatives/<sha256>/          thumb_256, thumb_512, thumb_1024, preview_2048, preview_raw
  edits/<asset id>/<sha256>.png  masks and repairs that the edits of a photo refer to
  object-views/                  what the model for objects saw in the last 20 photos, 17 MB each
  sounds/<account>/              music for films
  lookup-tables/<sha256>.lut     lookup tables that edits refer to
  exports/                       finished exports
  backups/                       copies of the database, unless there is another drive for them
  galleries/<gallery id>/        copies of photos that visitors of a link see
```

The database changes its own schema at the start, see [Change the database](../backend/dev-guide.md#change-the-database).

## Main processes

### Import

1. The browser announces the file and receives an upload token.
2. It sends the bytes to the API, which writes them to `uploads/`.
3. The API puts the job `ingest_asset` into the queue.
4. The worker calculates the checksum. If the account already has this photo, the existing one is used.
5. In one pass, Rust decodes the photo and creates all previews, while exiftool reads the metadata.
6. The file moves to its month in `originals/`, and the photo becomes `READY` (`backend/app/services/original_places.py`). If its capture date changes later, the worker moves the file. If the originals are on a [drive of their own](../network-storage.md) that is gone, the photo waits in the queue before step 4 (`backend/app/originals.py`).
7. A RAW photo is `READY` with the picture of the camera. `backend/app/services/raw_development.py` develops it when no import waits, with low priority. `assets.developed` says which photos still wait.

Open pages ask for changes instead of loading their lists again (`GET …/changes`). `assets.changed_at`, `project_assets.added_at` and `asset_metadata_states.updated_at` say what is new.

### RAW photos

LibRaw (`rawpy`) reads the sensor data, and Rust develops them (`native/src/raw.rs`, `lens.rs`, `profile.rs`). The worker stores the developed photo as a JPEG in full size, from which the smaller previews are made. Exports use the same development, so they look like the screen. The server delivers the preview with the chosen camera profile, and the browser renders the other edits on top. The base profiles are in `native/src/profiles.json`. Seven Fujifilm profiles combine PROVIA with the [colour differences derived from LightCraft](../../tools/camera_profiles/README.md) in `native/src/fuji.bin`. The rendering cache keeps each version and calibration separate.

Calibrations, own film profiles and lookup tables come from the crate `color-profiles` of Chroma Lab, which also finds color charts and calculates the grid of every profile. `backend/app/services/color_profiles.py` and `lookup_tables.py` keep them, see [ADR-0015](adrs/ADR-0015-values-in-edits.md).

### Editing

The browser renders the preview with the WASM build of `quickfix-renderer`. Only the settings are saved, in `asset_metadata_states`. When you zoom in, the server renders the visible part from the original. Server and browser use the same renderer, so an export looks like the preview.

### Export

The export runs in the API process, see [Export service](../backend/export-service.md). `renderings.py` gives its photos to [helpers](../helpers.md) if one is there, and `makings.py` does the same with films and merged photos. Exports that ended together with the server are begun once more at its next start.

### AI

Each account can choose Claude Code or Codex for photos and chat while the AI is off. Until then the server default applies. The worker starts the selected program, which looks at a reduced version of each new photo and returns a description, a score and the direction. The assistant runs the same program in the API process and can only use the tools of Arciva (`backend/app/services/agent_tools.py`). Changes of many photos are orders in the database (`backend/app/services/agent_orders.py`), with the state and the earlier edits of each photo. So they are finished after a restart, never done twice, and can be undone. See the specifications [ai-photos](../../openspec/specs/ai-photos/spec.md) and [chat-assistant](../../openspec/specs/chat-assistant/spec.md).

### People and things

Optional, for each account, and without any service. A loop in the worker (`backend/app/services/photo_scan.py`) looks at the preview of each new photo while nothing is imported. A detector finds people, animals and things; each is cut out and turned into a vector, faces with a model of their own. `subjects.py` compares the vectors, groups faces, and keeps what the user confirmed or refused. Both files of a RAW and JPEG pair share one result. See the specification [photo-recognition](../../openspec/specs/photo-recognition/spec.md) and [ADR-0009](adrs/ADR-0009-recognition.md).

### Helpers

Developing and recognising can also happen on [other computers](../helpers.md). `leases.py` decides who works on which photo and until when, for the worker of the server as well. A helper (`backend/helper/`) asks for work at `/v1/helper` (`backend/app/routers/helper_work.py`), fetches the file, and sends the result back. `shared_work.py` says for each kind of work what waits, what a helper gets, and how its answer is checked and stored. `waking.py` wakes helpers that sleep. While the originals are on another drive, `fresh_originals.py` keeps new RAW photos on the disk of the server until they are developed. All models are opened by `model_sessions.py`, on the processor; only a helper can use its graphics card, after another process has tried it (`backend/helper/graphics.py`). In the desktop application, `backend/desktop/helping.py` starts and ends the helper as a process of its own. See the specification [compute-helpers](../../openspec/specs/compute-helpers/spec.md) and [ADR-0013](adrs/ADR-0013-one-server-with-helpers.md).

### Storage at home

The originals can be on a [storage at home](../home-storage.md) while Arciva runs somewhere else. A program there (`backend/storage_agent/`) asks the server for orders at `/v1/storage`. Orders and answers are signed, because neither side trusts the other blindly. See the specification [home-storage](../../openspec/specs/home-storage/spec.md) and [ADR-0017](adrs/ADR-0017-storage-at-home.md).

### Galleries for visitors

`backend/share/` answers visitors, and `frontend/src/visitor/` is their page. Arciva serves both for galleries at its own address. Galleries for clients can also be on a [small server of their own](../gallery-host.md) with the same code. Arciva sends it copies of the photos and fetches what visitors said (`backend/app/services/gallery_host.py`). The gallery host never connects to Arciva. See [ADR-0019](adrs/ADR-0019-gallery-host.md).

### Deleting

Taking a photo out of a project removes a link. Moving it to the trash sets a time stamp. The worker deletes photos for good after 30 days, daily at 4:00 and at its start.

## Rules that apply everywhere

- **Load:** `backend/app/resources.py` decides from the cores and the memory how many photos are developed, imported and rendered at the same time. What costs time grows with the photos that are new, and not with those that are already there: a query for one photo must not read the whole library. What takes longer than a query, such as rendering, holds no connection to the database: there are only a few for all requests. More than one computer can give is the work of [helpers](#helpers), and not of more servers.
- **Two databases:** SQLite and PostgreSQL give the same answers. Where they need different SQL, `backend/app/sql.py` has an expression for both.
- **Regular work:** a job waits behind all photos that were imported before it, and a cron job as well. What must not wait for the end of a long import runs beside the queue, in a loop that `startup` in `backend/worker/worker.py` begins.
- **Accounts:** every query is limited to the account of the user. Accounts never share files, even if the content is the same.
- **Originals:** the image data is never changed. Turning, dates and edits are only in the database. Stars, labels and picks are an exception: they are also written as XMP into the file, or into an `.xmp` file for RAW.
- **Colour:** previews and exports keep the colour profile of the original.
- **Errors:** a photo that cannot be processed gets the state `ERROR` or `MISSING_SOURCE` and does not stop others.
- **Security:**
  - Passwords are hashed with Argon2, a few at a time and without holding a connection to the database. Attempts are limited for each account and each address (`services/attempts.py`).
  - The session cookie is `HttpOnly`, `SameSite=lax`, and `Secure` with the prefix `__Host-` over HTTPS.
  - `middleware.py` refuses large requests without a login and changes from other websites, and adds the content security policy. Code from other places, `eval` and scripts within the HTML do not run.
  - The containers run as a normal user with a file system that they cannot change. Only `app` and `worker` reach the internet.
- **Observability:** logs in files and on the console, traces with OpenTelemetry. There are no metrics.

## Known limits

- The API must run as **one process**: it keeps two requests from writing the same upload, and exports run in it. A restart interrupts exports, which begin once more. Uploads go on.
- Besides the owner, there are no roles, and projects cannot be shared between accounts.
- There is no password reset by email.
- The attempts for logins are counted in memory, and forgotten at a restart.
- Files are only stored on a local or mounted file system.

## Terms

| Term | Meaning |
| --- | --- |
| **Asset** | A photo in the database |
| **Original** | The imported file |
| **Derivative** | A preview calculated from the original |
| **Quick fix** | Name for edits in the code |
| **Image hub** | Name for the library in the code |
| **Ingest** | Processing after an upload |
