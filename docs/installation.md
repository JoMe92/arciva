# Installation

This guide installs Arciva on a server with Docker Compose. At the end you can log in at `http://localhost:8000`.

- [What you need](#what-you-need)
- [1. Get the files](#1-get-the-files)
- [2. Create the settings](#2-create-the-settings)
- [3. Choose where the data goes](#3-choose-where-the-data-goes)
- [4. Get the image](#4-get-the-image)
- [5. Start Arciva](#5-start-arciva)
- [6. Create the first account](#6-create-the-first-account)
- [Use it from a phone or another computer](#use-it-from-a-phone-or-another-computer)
- [If something does not work](#if-something-does-not-work)

> Do you want to use Arciva on one computer, or use the [AI functions](user-guide/suggestions.md#switch-on-the-ai)? The [desktop application](desktop.md) needs no Docker and is easier to install. The Docker image does not contain the programs for the AI.

## What you need

- A 64-bit computer (amd64 or arm64). A Raspberry Pi 5 is the reference machine.
- At least 4 GB of memory, and enough disk space for your photos plus previews.
- Docker Engine with the Compose plugin, version 2.24 or newer. Check with `docker compose version`.
- Git.

**Windows:** install Docker Desktop with the WSL 2 backend and run all commands of this guide in a WSL terminal, not in PowerShell. Clone into the WSL file system (for example `~/arciva`), which is much faster than a Windows drive.

**Raspberry Pi:** use a 64-bit system, and put the data on an SSD rather than the SD card.

## 1. Get the files

```bash
git clone https://github.com/JoMe92/arciva.git
cd arciva
```

Run all further commands in this folder.

## 2. Create the settings

```bash
cp deploy/.env.arciva.example deploy/.env.arciva
openssl rand -hex 32
```

Open `deploy/.env.arciva` in an editor and change:

- `SECRET_KEY`: the output of the second command.
- `POSTGRES_PASSWORD`: your own password. Put the same one into `DATABASE_URL`, between `arciva:` and `@postgres`. Use only letters and digits, because other characters have a meaning in the URL. The password is set when the database is first created, so choose it before the first start.
- `TZ` (add this line): your time zone, for example `TZ=Europe/Berlin`.

All other values can stay. [Configuration](configuration.md) explains them.

## 3. Choose where the data goes

The supplied Compose file stores data in `/media/jome/data/arciva`, a path of the author's machine. Replace it with your own by creating `deploy/docker-compose.local.yml`:

```yaml
services:
  app:
    volumes: &data
      - arciva_media:/data/media
      - arciva_logs:/data/logs
      - arciva_db:/data/db
  worker:
    volumes: *data
  jaeger:
    ports: !override
      - "127.0.0.1:16686:16686"
volumes:
  arciva_media:
  arciva_logs:
  arciva_db:
```

This keeps everything in Docker volumes. To see the photos as normal files in a folder of your choice, write the path in place of the volume name, for example `/srv/arciva/media:/data/media`. The `jaeger` part keeps the tracing page, which has no login, reachable from this computer only.

The commands below need both files each time. Define a short name for them:

```bash
alias arciva='docker compose -f deploy/docker-compose.arciva.yml -f deploy/docker-compose.local.yml --env-file deploy/.env.arciva'
```

Add this line to `~/.bashrc` to keep it. The rest of the documentation writes `arciva` for this command. Always run it in the repository folder, and never leave out `--env-file`: without it, the app starts with an empty database address and an unsafe key.

## 4. Get the image

### Option A: build it yourself

This always works, but takes a while on a small machine. One dependency comes from the GitHub package registry, which asks for a token even for public packages. Create a [classic personal access token](https://github.com/settings/tokens) with only the `read:packages` permission, then:

```bash
read -rs GITHUB_TOKEN && export GITHUB_TOKEN   # paste the token, then press Enter
docker build --build-arg GITHUB_TOKEN -t arciva:local .
```

Set `ARCIVA_IMAGE=arciva:local` in `deploy/.env.arciva`.

### Option B: use the published image

Each release is published as `ghcr.io/jome92/arciva` for amd64 and arm64. The package is currently private, so you need a GitHub account that has been given access:

```bash
docker login ghcr.io      # user name, and a token with read:packages as password
arciva pull
```

## 5. Start Arciva

```bash
arciva up -d --no-build
arciva ps
```

After a short time, `app`, `worker`, `postgres`, `redis` and `jaeger` are running. Check the app with `curl http://localhost:8000/health`.

## 6. Create the first account

Open <http://localhost:8000> **right away**. Whoever opens a new server first creates the first account. Enter an email address and a password with at least 8 characters.

![The page Create the first account](user-guide/images/first-account.webp "The first visit to a new server")

After that, sign-up is closed. Logged-in users add more accounts under **Settings → Add account**. Each account has its own projects and photos.

Continue with the [user guide](user-guide/README.md).

## Use it from a phone or another computer

With the supplied settings, login only works on `localhost` or over HTTPS. If you open `http://192.168.x.x:8000`, the login seems to succeed, but you stay logged out: the browser refuses to keep the login over an unencrypted connection.

- **Recommended:** set up HTTPS as described in [Configuration](configuration.md#https). Installing Arciva as an app and sharing photos into it also need HTTPS.
- **Only in a network you trust:** set `APP_ENV=dev` in `deploy/.env.arciva` and run `arciva up -d --no-build`. Passwords and photos then travel unencrypted. Never do this on a server that can be reached from the internet.

## If something does not work

| What you see | Cause and solution |
| --- | --- |
| `unauthorized` or `denied` when pulling the image | The published image is private. [Build it yourself](#option-a-build-it-yourself). |
| The build stops at `pnpm install` with 401 or 403 | The token is missing, expired, or lacks `read:packages`. |
| `unknown tag !override` | Compose is older than 2.24. Update Docker. |
| `port is already allocated` | Another program uses port 8000, 16686, 4317 or 4318. Stop it. Or use [another port](configuration.md#another-port) for Arciva. |
| Permission errors under `/media/jome` | `docker-compose.local.yml` is missing from the command. See [step 3](#3-choose-where-the-data-goes). |
| Login works, but the login page comes back | You use plain HTTP with an address other than `localhost`. See [above](#use-it-from-a-phone-or-another-computer). |
| `password authentication failed` in the log | `POSTGRES_PASSWORD` and `DATABASE_URL` differ, or the password was changed after the first start. |
| Photos stay in "processing" | Look at `arciva ps` and `arciva logs worker`. |

More help: [Operations](self-hosting.md#problems) and `arciva logs app`.
