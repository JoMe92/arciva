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
| `APP_ENV` | `dev` (template: `prod`) | `prod` sends the login cookie only over HTTPS and `localhost`. `dev` also allows plain HTTP and shows the description of the API at `/docs`. Use it only in a trusted network. |
| `SECRET_KEY` | – | Signs the logins. Required, at least 16 characters: `openssl rand -hex 32`. Whoever knows it can forge logins. It also encrypts secrets in the database: the links of galleries, second factors, the key of the [gallery host](gallery-host.md), and own keys for the search by meaning. Changing it logs everyone out, hides existing links, makes second factors work only with a recovery code, and ends the connection to the gallery host, to computers that help and to a storage at home. So keep it with your backups. |
| `ALLOWED_HOSTS` | – (found out) | The names under which browsers open Arciva, separated by commas, for example `photos.example.com`. Others are refused. Set it on every server that has a public name. Without it, Arciva answers to IP addresses, to names of the own network such as `nas` or `nas.local`, to Tailscale, and to your domain as soon as a browser opens it over HTTPS, or one of the apps, a [helper](helpers.md) or the storage at home uses it. `*` allows every name. |
| `CLIENT_ADDRESS_HEADER` | – | The header in which a service in front of the server names the visitor, for example `Fly-Client-IP` on Fly.io or `CF-Connecting-IP` with Cloudflare. **Only** if nobody can reach the server without this service: others could write any address into it. |
| `REQUIRE_SECOND_FACTOR` | `false` | With `true`, an account without a [second factor](self-hosting.md#second-factor) can do nothing but set one up. Recommended for every [server on the internet](public-server.md). |
| `SETUP_CODE` | a random one, in the log | What the first account needs. Set it if you cannot read the log. |
| `TZ` | `UTC` | Time zone, for example `Europe/Berlin`. It decides on which day a photo without a capture date was imported. |
| `MAX_UPLOAD_MB` | `200` (template: `1000`) | Largest file that can be uploaded, in MB. |
| `MAX_MEGAPIXELS` | `210` | Photos with more pixels are refused. Each million needs up to 20 MB of memory while a photo is developed. |
| `MAX_STORAGE_GB_PER_ACCOUNT` | `0` (no limit) | How much space the originals of an account may take. |
| `MAX_REQUESTS_PER_MINUTE` | `0` (no limit) | For servers whose users do not know each other. A project with many photos needs several hundred. |
| `MAX_CATALOG_MB` | `20000` | Largest catalog of another app that can be brought over, in MB. |
| `WORKER_CONCURRENCY` | `0` | How many photos are imported at the same time. With `0`, Arciva decides it from the processor and the memory: two on a Raspberry Pi, up to eight on a larger server. See [Larger servers](self-hosting.md#larger-servers). |
| `GALLERY_HOST_IMAGE` | – (`ghcr.io/jome92/arciva-gallery-host` in this version) | Another image for the [gallery host](gallery-host.md) that Arciva sets up at Fly.io, for example your own build. Fly.io has to be able to load it without a login. |
| `EXPORT_RETENTION_HOURS` | `24` | How long a finished export can be downloaded. |
| `TRASH_RETENTION_DAYS` | `30` | After how many days photos and drafts in the trash are deleted for good. |
| `ARCIVA_IMAGE` | – | The image to run: `ghcr.io/jome92/arciva:latest`, a fixed version, or your own `arciva:local`. Always set it. |

### Docker

Only for the supplied Compose file.

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_PORT` | `8000` | The port on this computer. |
| `APP_BIND` | `127.0.0.1` | Who reaches it: only this computer. `0.0.0.0` opens it to the network **without encryption**. [HTTPS](#https) does not need it. |
| `ARCIVA_MEDIA`, `ARCIVA_LOGS`, `ARCIVA_DB` | Docker volumes | Folders for photos, logs and the SQLite file, see [Where data is stored](#where-data-is-stored). |
| `PUID`, `PGID` | `1000` | The user and the group that own these files. Arciva runs as this user, without the rights of root. At the first start, existing files get this owner. |
| `ARCIVA_MEMORY` | `6g` | The most memory for each of `app` and `worker`. If less than 4 GB, photos with many megapixels can fail. With more, a [larger server](self-hosting.md#larger-servers) does more at the same time. |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1` | Which proxies may tell the address of a visitor. Set `*` if a proxy such as Caddy or Tailscale is in front, and **only** if nobody can go around it. In the container, `*` means all private networks, and the last address that is not in one of them is the visitor. Without this setting, all visitors share one limit for wrong passwords. A proxy with a public address needs its networks here, separated by commas, or the next setting. |

### Database and queue

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | – | PostgreSQL address. If it is empty, Arciva uses SQLite. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | template: `arciva` | Used once, when the database container first starts. They must match `DATABASE_URL`. To change the password later, see [Operations](self-hosting.md#change-the-password-of-the-database). |
| `APP_DB_PATH` | template: `/data/db/app.db` | The SQLite file. An absolute path that ends in `.db` and is not inside the media folder. |
| `REDIS_URL` | template: `redis://redis:6379/0` | Address of the job queue. Only the containers of Arciva reach it. |
| `REDIS_PASSWORD` | – | An additional password for the queue. Put it into `REDIS_URL` as well: `redis://:PASSWORD@redis:6379/0`. |

### Files

These are paths inside the container. To change where data is on your disk, change the volumes, see [Where data is stored](#where-data-is-stored).

| Variable | Default | Meaning |
| --- | --- | --- |
| `APP_MEDIA_ROOT` | template: `/data/media` | Photos, previews and exports. |
| `ORIGINALS_DIR` | – | Another folder for the originals only, such as a network drive. Needs one command first, see [Originals on a NAS](network-storage.md). |
| `BACKUP_DIR` | – | Another folder for the [backups](backup.md) of the database. It has to exist. Without it, they are on the drive with the originals, or in the media folder. |
| `BACKUP_INTERVAL_HOURS` | `24` | How often one is made. With 24, always at night. `0` makes none. |
| `LOGS_DIR` | `logs` (template: `/data/logs`) | Log files. |
| `EXIFTOOL_PATH` | found automatically | Another `exiftool` program. Versions from 13.20 to 13.67 can run code from a prepared photo. With them, exported and merged photos get no metadata. |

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
| `EDIT_MODELS_DIR` | `models` in the media folder | The models that find and remove objects (about 260 MB), and those that [recognise people and things](user-guide/suggestions.md#people-and-things) (about 740 MB, of which 290 MB find photos by words). The server loads each one from Hugging Face the first time it is needed. Without internet, put the files there yourself; `edit_models.py` and `recognition_models.py` in `backend/app/services` list them. They need no backup. |
| `USE_GRAPHICS_CARD` | `true` | Recognises people and things on the [graphics card](#graphics-card) of the server, if there is one that works. |
| `AI_PROGRAM` | `claude` | Default for photos and the assistant (`claude` or `codex`). Each account can choose another program in **Settings → AI** while the AI is off. |
| `CLAUDE_PATH`, `CODEX_PATH` | `claude`, `codex` | Where the program is. |
| `CLAUDE_MODEL` | `claude-sonnet-5-6` | The model that looks at the photos. `claude-opus-5-6` describes them about equally well, at twice the price per token. |
| `CLAUDE_CHAT_MODEL` | `claude-sonnet-5-6` | The model of the assistant. `claude-haiku-5-5` uses much less of your plan, but follows instructions and judges photos less well. |
| `CLAUDE_SEARCH_MODEL` | `claude-haiku-5-5` | The model that chooses the photos of a [search by meaning](user-guide/suggestions.md#search-by-meaning). It only reads descriptions, so a small one is enough. |
| `CODEX_MODEL` | – | The model of Codex for photos and assistant. Its own default if empty. |
| `CODEX_SEARCH_MODEL` | – | The model of Codex for the search by meaning. `CODEX_MODEL` if empty. |
| `AI_PHOTOS_AT_ONCE` | `8` | How many photos the AI looks at at the same time. Eight need about 500 MB of memory together, and little processor time. More is faster, and reaches the limit of your plan sooner. |
| `AI_CONFIG_ROOT` | `ai` next to the SQLite file | Where the program keeps the sign-in of each account. |
| `AI_SERVICE_KEY` | – | Key of a text service such as [TensorX](https://docs.tensorx.ai/). It is used for **all accounts** that have no key of their own, and you pay for it. Leave it empty if everybody should enter their own in **Settings → AI**. The service receives descriptions, dates, ratings and questions, never photos. |
| `AI_SERVICE_URL` | `https://api.tensorx.ai/v1` | Address of that service. |
| `AI_EMBEDDING_MODEL` | `qwen/qwen3-embedding-8b` | Its model for embeddings. |
| `AI_TEXT_MODEL` | `z-ai/glm-5.3-flash` | Its model that chooses the photos that fit. |

#### Graphics card

The worker looks for a graphics card that can be used with Direct3D 12, Vulkan or Metal, when the first photo waits. It tries the card in another process and compares it with the processor. If the card calculates something else, is slower, or crashes, the processor does the work. **Settings → AI** names the card that is used.

- **Desktop application, or an installation without Docker:** nothing to set up. On Linux, the card needs a driver for Vulkan.
- **Docker with an NVIDIA card:** install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html), and give the worker the card with `gpus: all` and `NVIDIA_DRIVER_CAPABILITIES=all`. The driver comes from your system. This way was not tried yet.
- **Docker with a card of AMD or Intel:** not possible, as the image has no driver for them. Connect the same computer as a [helper](helpers.md) with the desktop application.

If the worker ended three times while the card was calculating, the card is not used any more. Delete `graphics-crashes` in the folder of `EDIT_MODELS_DIR` to try it again, for example after an update of the driver.

### Rarely needed

| Variable | Default | Meaning |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | – | Only if the web app is served from another address than the API. A JSON list: `ALLOWED_ORIGINS=["https://photos.example.com"]`. A plain or comma-separated value stops the server from starting. The numbered form `ALLOWED_ORIGINS__0` from the templates has no effect. |
| `ALLOW_LAN_FRONTEND_ORIGINS` | `true` | With `APP_ENV=dev`, accept the development server not only on this computer, but also on local network addresses. |
| `DEV_FRONTEND_PORT` | `5173` | Port of that development server. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | – | Where traces are sent. Without it, tracing is off. |
| `FRONTEND_DIST_DIR` | set in the image | Folder with the built web app. |

## Where data is stored

`ARCIVA_MEDIA`, `ARCIVA_LOGS` and `ARCIVA_DB` decide this, see the [installation](installation.md#3-choose-where-the-data-goes). Other users of the computer cannot open these folders. To also protect them if the disk is stolen, [encrypt it](self-hosting.md#encrypt-the-disk).

| In the container | Content | Back up? |
| --- | --- | --- |
| `/data/media/originals` | Your photos, in [folders by year and month](network-storage.md#folders-and-names). A RAW file can have an `.xmp` file next to it with its rating. | **Yes** |
| `/data/media/edits` | Masks of layers, and parts of photos without removed objects | **Yes** |
| `/data/media/lookup-tables` | Lookup tables that edits use | **Yes** |
| `/data/media/sounds` | Music that was uploaded for films | Useful |
| `/data/media/derivatives` | Previews, can be created again | Useful |
| `/data/media/galleries` | Copies of photos that visitors of a gallery see | Useful |
| `/data/media/backups` | Copies of the database, unless there is [another drive](backup.md) for them | No, copy them to another disk |
| `/data/media/object-views` | What the model for objects saw in the last 20 photos, about 17 MB each, can be created again | No |
| `/data/media/uploads`, `/data/media/exports` | Temporary files | No |
| `/data/db` | SQLite database, if used | **Yes**, if used |
| `/data/logs` | Log files | No |
| `/var/lib/postgresql/data` in `postgres` | PostgreSQL: projects, ratings, edits, accounts | **Yes**, with `pg_dump` |

You need both the photos and the database. File names, projects and edits are only in the database. Do not rename or move files in the media folder.

To move data to another folder later: stop Arciva with `arciva down`, copy the old content to the new place, change the three settings, and start again.

To keep PostgreSQL in a folder too, add this to [`docker-compose.local.yml`](installation.md#3-choose-where-the-data-goes):

```yaml
services:
  postgres:
    volumes:
      - /srv/arciva/postgres:/var/lib/postgresql/data
```

## SQLite instead of PostgreSQL

For a single user, SQLite is enough. Set `DATABASE_URL=` (empty) and keep `APP_DB_PATH`. The `postgres` container still starts, but is not used. Existing data is not transferred between the two databases.

## Another port

Set `APP_PORT`, for example `APP_PORT=9000`, and open <http://localhost:9000>.

## HTTPS

HTTPS is needed to log in from other devices, to install Arciva as an app, and to share photos into it. If only your own devices need Arciva, [Tailscale](installation.md#use-it-from-a-phone-or-another-computer) is easier and safer, because nothing is open to the internet. This example uses [Caddy](https://caddyserver.com/), which gets the certificates itself. Replace `photos.example.com` with your own name, which must point to the server. Use a name for Arciva alone, not a folder of another website: programs under the same name can interfere with each other's logins.

Create `deploy/Caddyfile`:

```text
https://photos.example.com {
    reverse_proxy app:8000
}
```

Create or extend [`deploy/docker-compose.local.yml`](installation.md#3-choose-where-the-data-goes), and add it to the short command:

```yaml
services:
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

Add to `deploy/.env.arciva`:

```bash
ALLOWED_HOSTS=photos.example.com
FORWARDED_ALLOW_IPS=*
```

Start it with `arciva up -d --no-build` and open `https://photos.example.com`. Before you open a server to the internet, read [A server on the internet](public-server.md), which has a ready Caddy for this.

- **Public certificate:** ports 80 and 443 must be reachable from the internet while the certificate is issued.
- **Home network only:** add the line `tls internal` to the block. Caddy then creates its own certificate authority, which you must install on each device as trusted.
