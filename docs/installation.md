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
chmod 600 deploy/.env.arciva
openssl rand -hex 32     # for SECRET_KEY
openssl rand -hex 24     # for POSTGRES_PASSWORD
```

Open `deploy/.env.arciva` in an editor and set:

- `SECRET_KEY`: the output of the third command. It protects all logins, so keep it private.
- `POSTGRES_PASSWORD`: the output of the last command. Put the same one in place of `PASSWORD` in `DATABASE_URL`. The password is set when the database is first created, so choose it before the first start.
- `TZ` (add this line): your time zone, for example `TZ=Europe/Berlin`.

Arciva does not start without the first two. All other values can stay. [Configuration](configuration.md) explains them.

## 3. Choose where the data goes

Without a choice, everything is in Docker volumes. To see the photos as normal files in folders of your choice, set these in `deploy/.env.arciva`:

```bash
ARCIVA_MEDIA=/srv/arciva/media
ARCIVA_LOGS=/srv/arciva/logs
ARCIVA_DB=/srv/arciva/db
PUID=1000     # who owns the files: the output of id -u
PGID=1000     # and of id -g
```

Define a short name for the long command:

```bash
alias arciva='docker compose -f deploy/docker-compose.arciva.yml --env-file deploy/.env.arciva'
```

Add this line to `~/.bashrc` to keep it. The rest of the documentation writes `arciva` for this command. Always run it in the repository folder.

> **Your own changes** to the Compose file belong in `deploy/docker-compose.local.yml`, which Git ignores. Then add `-f deploy/docker-compose.local.yml` to the short command, after the first file.

## 4. Get the image

### Option A: build it yourself

This always works, but takes a while on a small machine. One dependency comes from the GitHub package registry, which asks for a token even for public packages. Create a [classic personal access token](https://github.com/settings/tokens) with only the `read:packages` permission, then:

```bash
read -rs GITHUB_TOKEN && export GITHUB_TOKEN   # paste the token, then press Enter
docker build --secret id=github_token,env=GITHUB_TOKEN -t arciva:local .
unset GITHUB_TOKEN
```

The token is only used during the build and does not become part of the image. Set `ARCIVA_IMAGE=arciva:local` in `deploy/.env.arciva`.

> If you built an image of version 0.49 or older, your token is in its history (`docker history --no-trunc`). Do not pass on such an image, and [delete the token](https://github.com/settings/tokens).

### Option B: use the published image

Each release is published as `ghcr.io/jome92/arciva` for amd64 and arm64. The package is currently private, so you need a GitHub account that has been given access:

```bash
docker login ghcr.io      # user name, and a token with read:packages as password
arciva pull
```

You can check that an image was really built from this repository, see [Check a download](self-hosting.md#check-a-download).

## 5. Start Arciva

```bash
arciva up -d --no-build
arciva ps
```

After a short time, `app`, `worker`, `postgres` and `redis` are running. Check the app with `curl http://localhost:8000/health`.

## 6. Create the first account

The first account owns the server and needs a setup code, so that no stranger can be faster. Arciva writes it to its log:

```bash
arciva logs app | grep "Setup code"
```

Open <http://localhost:8000> and enter the code, an email address and a password with at least 12 characters. If Arciva runs on a computer without a screen, first set up [the access from other devices](#use-it-from-a-phone-or-another-computer).

![The page Create the first account](user-guide/images/first-account.webp "The first visit to a new server")

After that, sign-up is closed. The owner adds more accounts under **Settings → Accounts of this server**. Each account has its own projects and photos. If others can reach the server, turn on the [second factor](self-hosting.md#second-factor).

Continue with the [user guide](user-guide/README.md).

## Use it from a phone or another computer

After the installation, only this computer reaches Arciva. Other devices need an encrypted connection. Installing Arciva as an app and sharing photos into it need it too.

- **Recommended: Tailscale.** Only your own devices reach Arciva, also when you travel, and nothing is open to the internet. Install [Tailscale](https://tailscale.com/download) on the server and on the phone, and sign in to the same account. Then run on the server:

  ```bash
  sudo tailscale serve --bg 8000
  tailscale serve status       # shows the address, https://<name>.<tailnet>.ts.net
  ```

  Open the address on the phone. Add `FORWARDED_ALLOW_IPS=*` to `deploy/.env.arciva`, so that Arciva sees the address of each device and not only the one of Tailscale.
- **Your own domain:** set up HTTPS as described in [Configuration](configuration.md#https). Needed if people without Tailscale shall open your galleries.
- **Only in a network you trust completely:** set `APP_ENV=dev` and `APP_BIND=0.0.0.0` in `deploy/.env.arciva` and run `arciva up -d --no-build`. Passwords and photos then travel unencrypted, and everybody in the network can read them. Never do this on a server that can be reached from the internet.

## If something does not work

| What you see | Cause and solution |
| --- | --- |
| `unauthorized` or `denied` when pulling the image | The published image is private. [Build it yourself](#option-a-build-it-yourself). |
| The build stops at `pnpm install` with 401 or 403 | The token is missing, expired, or lacks `read:packages`. |
| `Set it in deploy/.env.arciva` | `SECRET_KEY` or `POSTGRES_PASSWORD` is empty, or `--env-file` is missing. See [step 2](#2-create-the-settings). |
| `SECRET_KEY is missing or too simple` in the log | Use the output of `openssl rand -hex 32`. |
| `port is already allocated` | Another program uses port 8000. Stop it. Or use [another port](configuration.md#another-port) for Arciva. |
| `is not writable` in the log | The user `PUID` needs access to your folders. See [step 3](#3-choose-where-the-data-goes). |
| This setup code is wrong | Only the latest code counts: `arciva logs app`. After 10 wrong ones, wait a minute. |
| Login works, but the login page comes back | You use plain HTTP with an address other than `localhost`. See [above](#use-it-from-a-phone-or-another-computer). |
| `password authentication failed` in the log | `POSTGRES_PASSWORD` and `DATABASE_URL` differ, or the password was changed after the first start. |
| Photos stay in "processing" | Look at `arciva ps` and `arciva logs worker`. |

More help: [Operations](self-hosting.md#problems) and `arciva logs app`.
