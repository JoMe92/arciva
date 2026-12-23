# Arciva

Arciva is a project-first archive for photo projects. It keeps project cards with people, notes, and assets together, featuring background ingest, deduplication, RAW/EXIF reading, and fast thumbnail generation.

**Status: Alpha (v0.2.0)** — Expect schema/API changes between releases.

## Features

- **Project-Centric**: Organize assets, notes, and people metadata into projects.
- **Smart Ingest**: Async processing with deduplication and metadata extraction.
- **Modern Stack**: Bundled SPA + API in a single container.
- **Flexible Storage**: Works with Postgres (Compose) or SQLite (single-node/dev).

## Ways to run Arciva

| Where | How |
| :--- | :--- |
| Windows, Linux or Mac you work at | [Desktop application](docs/desktop.md), in its own window |
| Raspberry Pi or server without a screen | Docker (below), or [`arciva serve`](docs/desktop.md#without-a-screen) |
| WSL | [`arciva serve`](docs/desktop.md#wsl) or Docker |
| Phone or tablet, also iPhone | Browser, with the address of one of the above |

## Installation Guide (Linux)

### Prerequisites

- **Docker Engine** + **Docker Compose** plugin.
- **Hardware**: At least 4GB RAM recommended.

### Steps

1. **Clone the repository**:

    ```bash
    git clone https://github.com/JoMe92/arciva.git
    cd arciva
    ```

2. **Prepare the environment**:

    ```bash
    cp deploy/.env.arciva.example deploy/.env.arciva
    ```

    Edit `deploy/.env.arciva` (see [Configuration](#configuration) below).

3. **Start the stack**:

    ```bash
    docker compose -f deploy/docker-compose.arciva.yml --env-file deploy/.env.arciva up -d --build
    ```

4. **Access**: Open [http://localhost:8000](http://localhost:8000).

## Installation Guide (Windows)

### Prerequisites

- **Docker Desktop** (WSL2 backend recommended).
- **Hardware**: At least 4GB RAM.

### Steps

1. **Clone the repository**:
    Open a terminal (PowerShell or WSL2):

    ```bash
    git clone https://github.com/JoMe92/arciva.git
    cd arciva
    ```

    *Note: If using WSL2, clone inside the WSL filesystem (e.g., `\\wsl$\Ubuntu\home\user\...`) for best performance.*

2. **Prepare the environment**:

    ```bash
    cp deploy/.env.arciva.example deploy/.env.arciva
    ```

    Edit `deploy/.env.arciva` (see [Configuration](#configuration) below).

3. **Start the stack**:

    ```bash
    docker compose -f deploy/docker-compose.arciva.yml --env-file deploy/.env.arciva up -d --build
    ```

4. **Access**: Open [http://localhost:8000](http://localhost:8000).

### Troubleshooting (Windows)

- **Volume Permissions**: Ensure Docker Desktop has access to the drive.
- **Line Endings**: Clone with `git config core.autocrlf input` to avoid script errors.

## Accounts

The first visitor of a new server creates the first account, so open it right after the
installation. After that, sign-up is closed: whoever is logged in adds more accounts under
**Settings → Add account**. Every account has its own library.

Forgotten the password? Set a new one on the server:

```bash
docker compose -f deploy/docker-compose.arciva.yml exec app python -m backend.tools.set_password me@example.com
```

## Upright photos

Photos that lie on their side are turned during the import by a small model that runs on your
server. The Docker image contains it. Without Docker, get it once (77 MB) with
`pixi run fetch-orientation-model`, or set `ORIENTATION_MODEL_PATH`. If the AI below is on, it
sees the photos after that and turns what the model was not sure about.

## AI

Claude Code or Codex can describe every imported photo in English and suggest a rating. Your own ratings stay apart: you take a suggestion over, for one or many photos, or
ignore it. A pick is only suggested for the best of your whole library. It uses your own
subscription:

1. Install [Claude Code](https://code.claude.com/docs/en/setup), or
   [Codex](https://developers.openai.com/codex/cli) with `AI_PROGRAM=codex`, on the server for the
   user that runs Arciva.
2. Open **Settings → AI**, run the command shown there on the server and sign in. Arciva never
   sees your credentials.
3. Choose **Turn on**. From then on, a version of about 1000 pixels of each imported photo is
   sent to Anthropic or OpenAI and counts towards the limits of your plan.

The Docker image contains neither program, so this needs an installation without Docker.

The search finds words while you type. **Search by meaning** finds photos by what they show, in
your own words and language. The same program answers, which takes a few seconds. With `AI_SERVICE_KEY` from
[TensorX](https://docs.tensorx.ai/), embeddings do it in about one second,
and it starts by itself when no photo has your words. Only descriptions,
dates, ratings and questions are sent there, never photos.

### Assistant

With the AI functions on, **Assistant** (✦) opens a chat beside every page. Say what you want, in any
language: "Make this photo a bit warmer", "Give the selected photos 4 stars and export them 2048 pixels
wide". It knows which photo is open and which are selected.

- **Hand over whole tasks:** "Sort all photos without a project by subject", "Choose the ten best",
  "Tidy up similar photos". It works with the descriptions and scores the photos have already. Close the
  chat meanwhile; a dot on its button shows when it is done.
- **Ask how Arciva works:** "How do I crop a photo? Show me" explains it, opens the page and highlights
  what to press.
- **Transfer a look:** attach an example with the paper clip, paste it or drop it: "Give my photo this
  look". One of your own edited photos works too. Arciva measures the look and searches the values that
  suit your photo, instead of copying sliders.
- **In the style of a photographer:** 22 are in the library, from Ansel Adams to Saul Leiter. The answer
  says what was special and what only works while photographing. The values are our interpretation. For
  others, attach an example.
- **Ask about photography:** facts come from a collection with sources (`backend/app/knowledge`), numbers
  such as depth of field from a calculator. Answers from elsewhere say so.
- It uses the same adjustments as you and never generates pictures or changes original files.
- You see each step, can stop at any time, and undo everything an answer changed with one tap.
- It asks before it moves photos to the trash, removes them from a project or changes more than 50.
- It cannot delete anything for good, import from your device, change accounts or passwords, or reach
  the internet, your files or a shell.
- Requests, and versions of about 800 pixels of photos it looks at, go to Anthropic or OpenAI and
  count towards your plan. The log has the usage of each answer. `CLAUDE_CHAT_MODEL=claude-haiku-5-5`
  uses much less, but follows instructions and judges photos less well.

## Configuration

### Environment Variables (`deploy/.env.arciva`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `APP_ENV` | `prod` | Runtime environment (`prod` or `dev`). |
| `SECRET_KEY` | `change-me` | **Required**. Security key for sessions/auth. |
| `APP_PORT` | `8000` | Host port for the application. |
| `DATABASE_URL` | `postgresql+asyncpg://...` | Connection string for the database. |
| `APP_DB_PATH` | `/data/db/app.db` | Path to SQLite DB (if used). |
| `APP_MEDIA_ROOT` | `/data/media` | Internal path for media storage. |
| `TZ` | `UTC` | Time zone, for example `Europe/Berlin`. Decides on which day a photo without a capture date was imported. |
| `LOGS_DIR` | `/data/logs` | Internal path for logs. |
| `MAX_UPLOAD_MB` | `1000` | Max upload size in MB. |
| `WORKER_CONCURRENCY` | `2` | Number of concurrent worker tasks. |
| `EXPORT_RETENTION_HOURS` | `24` | How long to keep exports. |
| `TRASH_RETENTION_DAYS` | `30` | How long photos stay in the trash. |
| `REDIS_URL` | `redis://redis:6379/0` | Redis connection string. |
| `ORIENTATION_MODEL_PATH` | `models/orientation.onnx` | The model that finds photos lying on their side. |
| `AI_PROGRAM` | `claude` | The program for the AI functions: `claude` or `codex`. |
| `CLAUDE_PATH`, `CODEX_PATH` | `claude`, `codex` | Where the program is. |
| `CLAUDE_MODEL` | `claude-opus-5-6` | The model that looks at the photos. |
| `CLAUDE_CHAT_MODEL` | `claude-sonnet-5-6` | The model of the assistant. |
| `CODEX_MODEL` | | The model of Codex for both. Its default if empty. |
| `AI_CONFIG_ROOT` | `ai` next to the SQLite DB | Where the program keeps the sign-in of each account. |
| `AI_SERVICE_KEY` | | Key for a faster search by meaning. |
| `AI_SERVICE_URL` | `https://api.tensorx.ai/v1` | The service of that key. |
| `AI_EMBEDDING_MODEL` | `qwen/qwen3-embedding-8b` | Its model for embeddings. |
| `AI_TEXT_MODEL` | `z-ai/glm-5.3-flash` | Its model that chooses the photos that fit. |
| `ALLOWED_ORIGINS__0` | `http://localhost:8000` | CORS allowed origin. |
| `POSTGRES_USER` | `arciva` | Postgres username. |
| `POSTGRES_PASSWORD` | `arciva` | Postgres password. |
| `POSTGRES_DB` | `arciva` | Postgres database name. |
| `ARCIVA_IMAGE` | `ghcr.io/jome92/arciva:latest` | Docker image to use. |

### Changing Data Storage Paths

#### Media Files

To store media on a specific host directory instead of a Docker volume:

1. Open `deploy/docker-compose.arciva.yml`.
2. Update the `volumes` for `app` and `worker`:

    ```yaml
    - /your/host/path/media:/data/media
    ```

#### Database

**Postgres (Default)**:
To store Postgres data on a host directory:

1. Open `deploy/docker-compose.arciva.yml`.
2. Update the `volumes` for the `postgres` service:

    ```yaml
    - /your/host/path/postgres:/var/lib/postgresql/data
    ```

**SQLite**:
If you switch to SQLite (by unsetting `DATABASE_URL`):

1. Update `volumes` for `app` and `worker`:

    ```yaml
    - /your/host/path/db:/data/db
    ```

## Development Guide (Pixi)

We use [Pixi](https://pixi.sh/) for a reproducible development environment.

### Setup

1. **Install Pixi**:

    ```bash
    curl -fsSL https://pixi.sh/install.sh | bash
    ```

2. **Install Rust** with [rustup](https://rustup.rs/). The image pipeline in `native/` is written in Rust. Pixi builds it when you start the app, and `pixi run build-native` builds it on its own.

3. **Install Dependencies**:

    ```bash
    pixi install
    ```

4. **Setup Environment**:

    ```bash
    cp backend/.env.example .env
    cp frontend/.env.example frontend/.env.local
    pixi run setup
    ```

### Running the App

- **Full Stack (Recommended)**:

    ```bash
    pixi run dev-stack
    ```

    Starts API, Worker, Vite Dev Server, and database helpers.

- **Individual Services**:
  - Backend: `pixi run dev-backend`
  - Frontend: `pixi run dev-frontend`
  - Tests: `pixi run test-backend`

- **Without Pixi**: `pip install -r backend/requirements.txt ./native` in a Python 3.11 virtual environment.

## Release Automation

Container publishing is handled by `.github/workflows/docker-release.yml`. It pushes the multi-architecture image to `ghcr.io/jome92/arciva` with the built-in `GITHUB_TOKEN`, so no secrets are needed.

## Documentation

- [Documentation Index](docs/README.md)
- [Self-Hosting & Operations](docs/self-hosting.md)
- [Backend Guide](docs/backend/dev-guide.md)
- [Frontend Setup](docs/frontend/setup.md)
- [Architecture](docs/architecture/arc42.md)
- [Contributing](docs/contributing/conventions.md)
- [Agents & Automation](docs/Agents.md)

## License

MIT — see [LICENSE](LICENSE).
