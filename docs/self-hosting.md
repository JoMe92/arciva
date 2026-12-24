# Operations

How to look after a running Arciva server. To set one up, see [Installation](installation.md).

`arciva` stands for the short command from the [installation](installation.md#3-choose-where-the-data-goes):

```bash
alias arciva='docker compose -f deploy/docker-compose.arciva.yml -f deploy/docker-compose.local.yml --env-file deploy/.env.arciva'
```

Run everything in the repository folder. On Windows, use a WSL terminal: PowerShell damages the backup files when it redirects them.

## Daily commands

| Task | Command |
| --- | --- |
| Start, or apply changed settings | `arciva up -d --no-build` |
| Stop, keep all data | `arciva down` |
| Show the state | `arciva ps` |
| Follow the log | `arciva logs -f app worker` |

> **Careful:** `arciva down -v` deletes the Docker volumes, and with them the database and photos stored there.

## Update

1. Make a [backup](#backup). There is no way back to an older database without one.
2. Read the [release notes](https://github.com/JoMe92/arciva/releases).
3. Get the new files with `git pull`.
4. Get the new image: `arciva pull app worker` for the published one, or [build it again](installation.md#option-a-build-it-yourself).
5. Restart with `arciva up -d --no-build`.

The database is adapted automatically at the start. Set `ARCIVA_IMAGE` to a fixed version instead of `latest` if you want to decide yourself when to update.

## Backup

A complete backup has three parts: the database, the photos, and your settings. Make it while nobody imports or edits.

```bash
arciva exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > arciva.sql
arciva run --rm --no-deps -T --entrypoint tar app czf - -C /data media > arciva-media.tar.gz
cp deploy/.env.arciva deploy/docker-compose.local.yml /path/to/backup/
```

Move `arciva.sql` and `arciva-media.tar.gz` to another disk or machine as well. The settings contain passwords, so keep them private.

If the originals are on a [drive of their own](network-storage.md), `arciva-media.tar.gz` does not contain them. Back up that drive separately.

With SQLite, stop Arciva first (`arciva down`) and save the database folder in place of the first command:

```bash
arciva run --rm --no-deps -T --entrypoint tar app czf - -C /data db > arciva-db.tar.gz
```

**Settings → Download all originals** in the app is a good extra copy of your photos, but it is not a backup: projects, edits and accounts are missing.

## Restore

Restore into an **empty** installation, for example on a new machine. Install the files and settings from your backup, but do not start the app yet.

```bash
arciva up -d --wait --no-build postgres
arciva exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" "$POSTGRES_DB"' < arciva.sql
arciva run --rm --no-deps -T --entrypoint tar app xzf - -C /data < arciva-media.tar.gz
arciva up -d --no-build
```

With SQLite, unpack `arciva-db.tar.gz` the same way and skip the first two commands. Then log in and open a few photos. Passwords are those from the time of the backup. Try a restore once before you need it.

## Accounts and passwords

- **Add an account:** in the app under **Settings → Add account**.
- **Change your password:** **Settings → Change password**.
- **Forgotten password:** set a new one on the server. It asks for the password twice and logs the account out everywhere.

  ```bash
  arciva exec app python -m backend.tools.set_password me@example.com
  ```

After 10 wrong passwords within a minute, an address is blocked for a short time.

## What Arciva cleans up itself

- Photos in the trash: after 30 days (`TRASH_RETENTION_DAYS`).
- Uploads that were never finished: after a day.
- Exports: after 24 hours (`EXPORT_RETENTION_HOURS`). The files are removed when the next export starts.

## Logs and monitoring

- `arciva logs app` shows requests and exports, `arciva logs worker` the processing of photos.
- `/data/logs/backend.log` holds the same for longer: up to five older files of 5 MB each.
- `http://localhost:8000/health` answers while the app is running.
- Jaeger at `http://localhost:16686` shows how long each step takes, see [Tracing](learning/jaeger.md). It has no login, so do not make it public.

## Security

- Use [HTTPS](configuration.md#https) as soon as other devices connect.
- Set your own `SECRET_KEY` and `POSTGRES_PASSWORD`.
- The supplied Compose file opens the Jaeger ports 16686, 4317 and 4318 to the network. The `docker-compose.local.yml` from the installation limits this.
- All accounts can add further accounts. There are no roles. Accounts do not see each other's photos.

## Problems

| Problem | What to do |
| --- | --- |
| A container restarts again and again | `arciva logs app`. Often a setting is wrong: paths must be absolute, and `ALLOWED_ORIGINS` must be a JSON list. |
| Uploaded photos never become ready | `arciva ps`, then `arciva logs worker`. Restart with `arciva restart worker`. Check the free disk space with `df -h`. |
| Uploads failed after a restart | Expected: a restart ends running uploads. Import the files again, finished ones are recognised. |
| "The storage with the originals is not connected" | Check the drive, for example with `ls /mnt/photos`, then `arciva restart app worker`. See [Originals on a NAS](network-storage.md#when-the-drive-is-gone). |
| Large files are refused | Raise `MAX_UPLOAD_MB`, and the limit of your proxy if it has one. |
| "Not authenticated" right after login | Plain HTTP with an address other than `localhost`, see [Installation](installation.md#use-it-from-a-phone-or-another-computer). |
| The page loads, but shows no data | See the log of `app`. Behind a proxy, check that it also forwards `/v1`. |
| The machine runs out of memory during an import | Lower `WORKER_CONCURRENCY` to 1. |
| All photos are missing after a change | The app started with other volumes or without `--env-file`. Stop it, and compare the command and `docker-compose.local.yml`. The old data is still in the old place. |

If this does not help, open an [issue](https://github.com/JoMe92/arciva/issues) with the version, the relevant log lines and what you did. Remove passwords and email addresses first.
