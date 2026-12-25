# Running without containers

Runs the API, the worker and the web app directly on your machine. Use it on arm64, where the [Pixi setup](../backend/dev-guide.md) is not available, or if you do not want Docker.

## What you need

- Python 3.12
- [Rust](https://rustup.rs/), to build `native/`
- exiftool (Debian, Ubuntu, Raspberry Pi OS: `sudo apt install libimage-exiftool-perl`). The version of Debian 13 is not safe, and exports get no metadata with it: take [13.68 or newer](https://exiftool.org/) and set `EXIFTOOL_PATH`.
- Redis on port 6379
- Node 24 and pnpm 12, see [Frontend setup](../frontend/setup.md)

PostgreSQL is optional. Without it, Arciva uses SQLite.

## Set up

```bash
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
pip install ./native
cp backend/.env.example .env
mkdir -p ~/arciva-data/db ~/arciva-data/media
```

If your `.venv` still has Python 3.11, delete it and create it again: some packages need 3.12.

The database is created at the first start. For PostgreSQL, set `DATABASE_URL` in `.env`.

## Run

Use one terminal for each, in the repository folder:

```bash
. .venv/bin/activate && uvicorn backend.app.main:app --reload --port 8000
```

```bash
. .venv/bin/activate && PYTHONPATH=. arq backend.worker.worker.WorkerSettings
```

```bash
pnpm --filter ./frontend dev
```

Open <http://localhost:5173>. The API is documented at <http://localhost:8000/docs>.

With Pixi available, `USE_DOCKER=false pixi run dev-stack` starts the same, using your own Redis.

After a change in `native/`, run `pip install ./native` again and restart both Python processes.

## Data

The photos and the database are in `~/arciva-data`, as set in `.env`, and the logs in `.dev/logs`. To start from scratch, stop everything and delete that data folder.
