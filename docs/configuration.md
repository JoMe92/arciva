# Configuration

The server reads its settings from `deploy/.env.arciva`. After a change, run:

```bash
arciva up -d --no-build
```

`arciva` is the short command from the [installation](installation.md#3-choose-where-the-data-goes). Personal settings such as theme or thumbnail size are in the app under **Settings**.

## Settings

"Default" is the value if the line is missing. The supplied template sets some of them differently.

### Application

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_ENV` | `dev` (template: `prod`) | `prod` sends the login cookie only over HTTPS and `localhost`. `dev` also allows plain HTTP. Use it only in a trusted network. |
| `SECRET_KEY` | `changeme` | Signs the logins. Set a long random value. Changing it logs everyone out. |
| `TZ` | `UTC` | Time zone, for example `Europe/Berlin`. It decides on which day a photo without a capture date was imported. |
| `MAX_UPLOAD_MB` | `200` (template: `1000`) | Largest file that can be uploaded, in MB. |
| `MAX_CATALOG_MB` | `20000` | Largest catalog of another app that can be brought over, in MB. |
| `WORKER_CONCURRENCY` | `2` | How many photos are processed at the same time. More is faster, but needs more memory. |
| `EXPORT_RETENTION_HOURS` | `24` | How long a finished export can be downloaded. |
| `TRASH_RETENTION_DAYS` | `30` | After how many days photos and drafts in the trash are deleted for good. |
| `APP_PORT` | `8000` | Leave this at 8000, see [Another port](#another-port). |
| `ARCIVA_IMAGE` | – | The image to run: `ghcr.io/jome92/arciva:latest`, a fixed version, or your own `arciva:local`. Always set it. |

### Database and queue

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | – | PostgreSQL address. If it is empty, Arciva uses SQLite. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | template: `arciva` | Used once, when the database container first starts. They must match `DATABASE_URL`. |
| `APP_DB_PATH` | template: `/data/db/app.db` | The SQLite file. An absolute path that ends in `.db` and is not inside the media folder. |
| `REDIS_URL` | template: `redis://redis:6379/0` | Address of the job queue. |

### Files

These are paths inside the container. To change where data is on your disk, change the volumes, see [Where data is stored](#where-data-is-stored).

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_MEDIA_ROOT` | template: `/data/media` | Photos, previews and exports. |
| `ORIGINALS_DIR` | – | Another folder for the originals only, such as a network drive. Needs one command first, see [Originals on a NAS](network-storage.md). |
| `LOGS_DIR` | `logs` (template: `/data/logs`) | Log files. |
| `EXIFTOOL_PATH` | found automatically | Another `exiftool` program. |

### Map

| Variable | Default | Meaning |
| --- | --- | --- |
| `MAP_TILES_URL` | – | Address of the pictures of a detailed map, for example `https://tiles.example.com/{z}/{x}/{y}.png`. Without it, the [map](user-guide/library.md#map) shows coasts, borders and towns that are part of Arciva. **With it, the browser asks this server for each part of the map, so whoever runs it learns which places you look at.** Follow its terms of use, or run your own. |
| `MAP_TILES_ATTRIBUTION` | `© OpenStreetMap contributors` | The source that the map names. |

### Upright photos and AI

See [Suggestions and AI](user-guide/suggestions.md) for what these functions do and what is sent. [Set up the AI](ai-setup.md) explains the installation. It works only without Docker, because the image contains neither Claude Code nor Codex.

| Variable | Default | Meaning |
| --- | --- | --- |
| `ORIENTATION_MODEL_PATH` | `models/orientation.onnx` | The model that finds photos lying on their side. It is part of the image and of the desktop application. For development, get it with `pixi run fetch-orientation-model` (77 MB). |
| `EDIT_MODELS_DIR` | `models` in the media folder | The models that find and remove objects (about 260 MB), and those that [recognise people and things](user-guide/suggestions.md#people-and-things) (about 450 MB). The server loads each one from Hugging Face the first time it is needed. Without internet, put the files there yourself; `edit_models.py` and `recognition_models.py` in `backend/app/services` list them. They need no backup. |
| `AI_PROGRAM` | `claude` | The program for the AI functions: `claude` or `codex`. |
| `CLAUDE_PATH`, `CODEX_PATH` | `claude`, `codex` | Where the program is. |
| `CLAUDE_MODEL` | `claude-opus-5-6` | The model that looks at the photos. |
| `CLAUDE_CHAT_MODEL` | `claude-sonnet-5-6` | The model of the assistant. `claude-haiku-5-5` uses much less of your plan, but follows instructions and judges photos less well. |
| `CODEX_MODEL` | – | The model of Codex for both. Its own default if empty. |
| `AI_CONFIG_ROOT` | `ai` next to the SQLite file | Where the program keeps the sign-in of each account. |
| `AI_SERVICE_KEY` | – | Key of a text service such as [TensorX](https://docs.tensorx.ai/). It makes the search by meaning faster. It receives descriptions, dates, ratings and questions, never photos. |
| `AI_SERVICE_URL` | `https://api.tensorx.ai/v1` | Address of that service. |
| `AI_EMBEDDING_MODEL` | `qwen/qwen3-embedding-8b` | Its model for embeddings. |
| `AI_TEXT_MODEL` | `z-ai/glm-5.3-flash` | Its model that chooses the photos that fit. |

### Rarely needed

| Variable | Default | Meaning |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | local addresses | Only if the web app is served from another address than the API. A JSON list: `ALLOWED_ORIGINS=["https://photos.example.com"]`. A plain or comma-separated value stops the server from starting. The numbered form `ALLOWED_ORIGINS__0` from the templates has no effect. |
| `ALLOW_LAN_FRONTEND_ORIGINS` | `true` | With `APP_ENV=dev`, also accept the development server on local network addresses. |
| `DEV_FRONTEND_PORT` | `5173` | Port of that development server. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | – (Compose sets Jaeger) | Where traces are sent. Without it, tracing is off. |
| `FRONTEND_DIST_DIR` | set in the image | Folder with the built web app. |

## Where data is stored

The volumes in `deploy/docker-compose.local.yml` decide this. Create that file as described in the [installation](installation.md#3-choose-where-the-data-goes).

| In the container | Content | Back up? |
| --- | --- | --- |
| `/data/media/originals` | Your photos, in [folders by year and month](network-storage.md#folders-and-names). A RAW file can have an `.xmp` file next to it with its rating. | **Yes** |
| `/data/media/edits` | Masks of layers, and parts of photos without removed objects | **Yes** |
| `/data/media/derivatives` | Previews, can be created again | Useful |
| `/data/media/uploads`, `/data/media/exports` | Temporary files | No |
| `/data/db` | SQLite database, if used | **Yes**, if used |
| `/data/logs` | Log files | No |
| `/var/lib/postgresql/data` in `postgres` | PostgreSQL: projects, ratings, edits, accounts | **Yes**, with `pg_dump` |

You need both the photos and the database. File names, projects and edits are only in the database. Do not rename or move files in the media folder.

To move data to another folder later: stop Arciva with `arciva down`, copy the old content to the new place, change the volumes of **both** `app` and `worker`, and start again.

To keep PostgreSQL in a folder too, add this to `docker-compose.local.yml`:

```yaml
services:
  postgres:
    volumes:
      - /srv/arciva/postgres:/var/lib/postgresql/data
```

## SQLite instead of PostgreSQL

For a single user, SQLite is enough. Set `DATABASE_URL=` (empty) and keep `APP_DB_PATH`. The `postgres` container still starts, but is not used. Existing data is not transferred between the two databases.

## Another port

The supplied Compose file cannot change the port with `APP_PORT` alone. Use this in `docker-compose.local.yml` instead, here for port 9000:

```yaml
services:
  app:
    ports: !override
      - "9000:8000"
```

## HTTPS

HTTPS is needed to log in from other devices, to install Arciva as an app, and to share photos into it. This example uses [Caddy](https://caddyserver.com/), which gets the certificates itself. Replace `photos.example.com` with your own name, which must point to the server.

Create `deploy/Caddyfile`:

```text
https://photos.example.com {
    reverse_proxy app:8000
}
```

Extend `deploy/docker-compose.local.yml`:

```yaml
services:
  app:
    ports: !reset []        # only Caddy is reachable from outside
    # keep the volumes from the installation here
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
volumes:
  caddy_data:
```

Merge these entries into the existing `services` and `volumes` sections; each may appear only once. Start it with `arciva up -d --no-build` and open `https://photos.example.com`.

- **Public certificate:** ports 80 and 443 must be reachable from the internet while the certificate is issued.
- **Home network only:** add the line `tls internal` to the block. Caddy then creates its own certificate authority, which you must install on each device as trusted.
