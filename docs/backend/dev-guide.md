# Development setup

How to run Arciva from source and change the backend. To only use Arciva, see [Installation](../installation.md).

## What you need

- Linux or macOS on an Intel or AMD processor for the Pixi setup. On arm64 (Raspberry Pi, Apple Silicon) follow [Running without containers](../operations/local-infra.md).
- [Pixi](https://pixi.sh/), which installs Python, Node and exiftool.
- [Rust](https://rustup.rs/) for the image pipeline in `native/`.
- Docker, for Redis and PostgreSQL. Not needed if both run locally.
- pnpm 12, and a GitHub token with `read:packages`, see [Frontend setup](../frontend/setup.md#install-the-packages).

## Set up

```bash
pixi install
cp backend/.env.example .env
cp frontend/.env.example frontend/.env.local
pixi run setup
```

`backend/.env.example` stores the data in `~/arciva-data`. Without a `.env` file it goes to `.dev/app-data`. Both paths in the file must be absolute.

### A worktree for tests

```bash
python3 tools/setup_worktree.py            # or only: backend, frontend
```

This makes a `.venv` with exactly the packages of the lockfiles and the native module, the ExifTool of the image, and `node_modules`, without starting anything. It needs [uv](https://docs.astral.sh/uv/), Rust and pnpm, and also works on arm64. The files come from the caches of uv and pnpm, and the native module of each state of `native/` is built only once and kept in `~/.cache/arciva-dev`. So the first worktree takes minutes, and the next ones seconds. Run it again after `git pull`, or after a change in `native/`, which it then builds with faster settings than a release. Everything in `~/.cache/arciva-dev` can be deleted at any time.

`tools/check.py` uses this `.venv` by itself, unless another environment is active.

## Run

```bash
pixi run dev-stack
```

This starts Redis and PostgreSQL if needed, the API on port 8000, the worker, and the web app on <http://localhost:5173>. The database is SQLite unless `DATABASE_URL` is set.

| Command | Effect |
| --- | --- |
| `pixi run dev-stack` | Everything |
| `pixi run dev-stack-pwa` | Everything, with the service worker in development mode |
| `pixi run dev-backend` | Only the API |
| `pixi run dev-frontend` | Only the web app |
| `pixi run test-backend` | Backend tests |
| `pixi run build-native` | Build the Rust module again |
| `pixi run lint-frontend`, `pixi run build-frontend` | Check and build the web app |
| Ctrl+C in the terminal of the stack | Stop everything. The database keeps its data. |
| `pixi run down` | Only stop Redis and PostgreSQL, for example if they are left over. The database keeps its data. |
| `./dev.sh reset` | The same, and **delete the PostgreSQL data of the development stack** |
| `./dev.sh ps`, `logs`, `doctor` | State, logs, and a check of the setup |

Logs are in `.dev/logs`, as `backend`, `worker` and `frontend`, each with `.out.log` and `.err.log`. The API is documented at <http://localhost:8000/docs>.

The API reloads after a change. **The worker does not:** restart the stack after changes that it uses.

## Structure

[Backend structure](../learning/backend-structure.md) explains the folders. In short: routes in `backend/app/routers/`, logic in `backend/app/services/`, tables in `models.py`, request and response types in `schemas.py`, and background jobs in `backend/worker/worker.py`.

## Look at the page for visitors

`backend/share` has everything for visitors of a gallery. It runs in two places: in Arciva for galleries at its own address, where `services/gallery_visits.py` gives it the data, and as the gallery host, a small server of its own for the [galleries for clients](../../openspec/changes/client-galleries/proposal.md), where `store.py` does. `place.py` says what both have to offer. It never imports `backend/app`. Arciva publishes to it with `services/gallery_host.py`, and `tests/test_share_from_arciva.py` runs both together. To look at its page without Arciva, use a folder of JPEG files:

```bash
pnpm --filter ./frontend build:gallery
python -m backend.share.demo PHOTOS DATA frontend/dist-gallery --port 8330
```

The links are printed, and saved in `DATA/links.txt`. Texts, names and answers are made up.

To publish from your Arciva to a gallery host on the same computer:

```bash
export GALLERY_DATA=DATA GALLERY_PAGES=frontend/dist-gallery PORT=8330
GALLERY_KEY_SHA256=$(printf %s "a key for testing" | sha256sum | cut -d' ' -f1) python -m backend.share
```

Then enter `http://localhost:8330` and the key under **Settings → Sharing → Another server**.

## Change the database

There is no migration tool. `ensure_base_schema()` in `backend/app/schema_utils.py` runs whenever the API or the worker starts. It creates missing tables, columns and indexes.

- **New table:** add it to `models.py`.
- **New column:** add it to `models.py` **and** to `ADDED_COLUMNS` in `schema_utils.py`. Otherwise it only exists in new databases.
- **Other changes:** write a repair step in `schema_utils.py` that can run repeatedly and works with both PostgreSQL and SQLite.

The list of a project is read from two indexes that have all its columns, `ix_assets_row_source` and `ix_project_assets_listed`. A new column of the list belongs there, too. A test fails otherwise. See [ADR-0014](../architecture/adrs/ADR-0014-lean-photo-list.md).

The project API sets UTC timestamps on creation and changes so two projects created within one second can still be sorted newest first on SQLite. The phone and server use the ID to break exact ties. The session keeps the written values after commit, so creating or editing a project needs no second read of that row.

The library [pages projects](../../backend/app/services/project_counts.py) by the latest live addition in `ix_project_assets_shown`, with the project ID to break ties. Select the page before counting photos. The overview and details count links in the index and subtract the few uploads that are duplicates or have stopped. An upload with an active writer still counts. The open list keeps a place for a stopped upload.

The [automatic covers](../../backend/app/services/project_covers.py) share one query across all cards. The database ranks only picked photos, then uses `ix_project_assets_shown` to find the newest usable photo for each project without a pick. When a project needs several previews, look up sparse picks by link ID. If the ID list would grow past four times the preview limit, read picks in order of addition. Keep the tests for the query count in `test_projects.py` and the SQLite query plans in `test_photo_date.py` when changing the order.

An open page asks for changes every few seconds. [Find changed IDs](../../backend/app/services/library.py) by timestamp before checking whether a photo belongs to the project. Removed links still signal a change. Apply the limit to distinct IDs, since one photo can change in more than one project. On SQLite, stream the branches with `UNION ALL` into `DISTINCT` so the limit can stop the scan. Use `UNION` on PostgreSQL to let the planner merge sorted rows from indexes. The project total counts live links in the index and subtracts temporary duplicates from uploads. This count still grows with project size. The library reuses the processing count for the worker status.

When a [device sends changes](../../backend/app/services/device_changes.py), look up exact project and photo pairs. Independent lists of projects and photos can match thousands of unrelated links. Lock the metadata in a consistent order, skip the edits for a batch of ratings, and read versions for conflicts together. The [app queue](../../frontend/src/shared/saving/outbox.ts) tracks the rows touched since the last successful write. Acknowledging an older write must leave a newer edit in the queue.

After restoring a project, [recount live links](../../backend/app/services/project_backup.py) for up to 500 photos per query. Scope the count to the account that owns the new project. A photo that is already in the library can belong to several projects.

On worker recovery, [read the queue IDs together](../../backend/app/services/jobs.py). Paging by position can skip jobs as a worker takes them. Fetch at most 256 job bodies at a time. The list of IDs still needs memory proportional to the queue size.

The SQL files in `backend/migrations/` are history and are not run.

### Measure with many photos

A query that is fast with your photos can take minutes with 300,000. This tool fills a database of its own with photos that do not exist, and measures the requests of the library:

```bash
python -m backend.tools.benchmark_library --folder /tmp/arciva-bench --photos 300000
```

Add `--only jumps --rounds 30` to measure direct jumps with at least 5,101 photos. After the first 100 photos, it times the first window including the directory build, then 30 windows at 90% of the list and one compact request for the rest. It checks both windows against the IDs of the compact list and reports response sizes with gzip. These are local API calls without network latency or picture files. Use a fresh folder to change the number of photos.

This one does the same for the pages of one large project, with RAW and JPEG pairs. It also counts how much of the database is read, which decides about the time on a hard disk, and measures with an empty cache:

```bash
python -m backend.tools.benchmark_project --folder /tmp/arciva-project
```

This one measures the preselection of the search by meaning, which finds and orders descriptions before an AI reads the best ones. `--unprepared` shows how long it takes before the worker has prepared the words:

```bash
python -m backend.tools.benchmark_search --folder /tmp/arciva-search --photos 54000
```

This one starts a server with the same library and an AI that only waits, asks two questions at a time, and opens previews on 60 connections meanwhile. It fails if a request gets no answer, for example because all connections to the database were busy for 30 seconds:

```bash
python -m backend.tools.benchmark_load --folder /tmp/arciva-search
```

The words of each description are in the table `photo_words`, as numbers that NumPy counts for all photos at once. This is no full-text index: common words are in most descriptions, so an index leads to nearly all photos anyway, and both databases need one of their own. Triggers delete the words when a text changes, and the worker prepares them again. If you change how a text is split or put together, raise `VERSION` in `photo_words.py`.

A request goes on after the browser has ended it: the server creates the whole list and only then finds nobody to send it to. In a test with a project of 10,900 files, the browser left after 20 ms, and the server still built the answer of 5.9 MB. So the frontend must not ask for a list again while it waits for one, see `useListRequests` in the workspace.

How much memory a connection to SQLite gets (`_CACHE_KB` in `db.py`) hardly matters, because SQLite reads up to 1 GB of the file as part of the memory that all connections share. Pages of 4 KB that a second look at the lists of a project with 10,900 files read again, and the memory of six connections:

| Cache | With the mapping | Without it |
| --- | --- | --- |
| 2 MB | 0 pages | 31,767 pages, 34 MB |
| 8 MB | 0 pages | 11,800 pages, 32 MB |
| **16 MB** | 0 pages | 10,847 pages, 42 MB |
| 32 MB | not measured | 0 pages, 188 MB |

SQLite chooses an index by its statistics. The worker looks every hour and after every 1,000 imported photos whether a table has grown or shrunk by half, and renews those of this table; once a week it renews all. `ensure_base_schema()` adds those of a new index. A new library has none. Of two indexes that seem equally good, SQLite then takes the one that was made last, which differs from library to library. So a query must be fast without statistics too: test the plan, as in `test_star_search.py`. Every index begins with `user_id`, and most servers have only a few accounts, so an index of `user_id` alone helps nobody. Use `belongs_to()` from `db.py` where SQLite should start with another column.

## Change a dependency

`requirements.txt` holds the exact version and checksum of every package, so that nobody can slip in another one. Change `requirements.in` and make it again with [uv](https://docs.astral.sh/uv/). The first lines of the file contain the command, which is the same for `packaging/`. `requirements-tests.txt` has what only the tests need. Dependabot does this for updates.

## Test

```bash
pixi run test-backend
```

The tests need neither Redis nor PostgreSQL. Two variables name an **empty PostgreSQL database, which the tests delete**, for example `postgresql+asyncpg://postgres:test@localhost/postgres`:

- `TEST_DATABASE_URL`: all tests use it instead of SQLite.
- `TEST_POSTGRESQL_URL`: only the tests of the database schema use it, next to SQLite.

CI runs the tests in several processes, which you can do as well, if the computer has enough memory:

```bash
pip install --require-hashes -r backend/requirements-tests.txt
pytest -q -n auto --dist loadfile -m "not alone" backend
pytest -q -m alone backend
```

Each process has its own folder and, with PostgreSQL, its own database next to the given one. All tests of a file run in the same process, and each file begins with an empty database. Mark a test with `@pytest.mark.alone` if it fails when the computer is busy, for example because something has to happen within a second. A test must not use a fixed port or a file outside of `tmp_path`, and the parameters of `parametrize` must not be random.

The tests hash passwords with a fast setting (`fast_passwords` in `conftest.py`). The program that stands in for Claude Code only loads the MCP client if the test gave it a plan with tools.

CI runs all tests with both databases. Where they need different SQL, use the expressions in `backend/app/sql.py`, and do not ask for the name of the database.

To test with your own photos, see [the fixtures](../../backend/tests/fixtures/README.md), and never commit them. The checks that run in CI are listed in [Contributing](../contributing/conventions.md#checks).

### RAW files

The tests with real RAW files are skipped if the files are missing. `python tools/raw_tests/download_samples.py` downloads free (CC0) samples of 35 cameras, or only some with a part of their name, for example `Fujifilm`. Git ignores them.

`tools/camera_profiles/build.py` makes the base camera profiles from further samples. Only run it if you want to change the profiles. For the Fujifilm corrections, see the [LightCraft data, credits and reproduction steps](../../tools/camera_profiles/README.md).

## Try the import by hand

1. `POST /v1/uploads/init` returns an asset ID and an upload token.
2. `PUT /v1/uploads/{asset_id}` sends the file, with the token in `X-Upload-Token`. After a break, `GET` on the same path says how much arrived, and `Upload-Offset` sends the rest.
3. `POST /v1/uploads/complete` starts the processing.
4. `GET /v1/image-hub/asset-status` shows the progress until `READY`.

You must be logged in for this. See the [HTTP API](api.md).

## Build the desktop application

```bash
pnpm --filter ./frontend build
pip install -r backend/requirements.txt -r packaging/requirements.txt
pip install ./native
python packaging/fetch_tools.py
pyinstaller --noconfirm packaging/arciva.spec   # dist/arciva
python -m backend.desktop                       # or run it from the source
```

PyInstaller builds only for the system it runs on. The workflow uses one computer for each.

## Problems

| Problem | Solution |
| --- | --- |
| The API stops at the start | `APP_DB_PATH` and `APP_MEDIA_ROOT` must be absolute and writable, and the database must not be inside the media folder. |
| Photos stay in `QUEUED` | Redis or the worker is not running. See `.dev/logs/worker.err.log`. |
| CORS error in the browser | With `APP_ENV=dev`, local network addresses are allowed. Others need `ALLOWED_ORIGINS` as a [JSON list](../configuration.md#rarely-needed). `dev.sh` removes this variable. |
| `arciva_imaging` is missing, or the start stops because it was not built from the sources in `native/` | `pixi run build-native` |
