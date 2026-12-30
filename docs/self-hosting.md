# Operations

How to look after a running Arciva server. To set one up, see [Installation](installation.md).

`arciva` stands for the short command from the [installation](installation.md#3-choose-where-the-data-goes):

```bash
alias arciva='docker compose -f deploy/docker-compose.arciva.yml --env-file deploy/.env.arciva'
```

If you have a `docker-compose.local.yml`, it also contains `-f deploy/docker-compose.local.yml`. Run everything in the repository folder. On Windows, use a WSL terminal: PowerShell damages the backup files when it redirects them.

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

Updates also close security holes, for example in the libraries that read photos. The owner can turn on **Settings → Updates → Look for new versions**. Only then does Arciva ask GitHub, once a day or when you choose **Check now**. Connected Android apps can also ask this server for the latest APK version. **How to update** shows the steps and a command for the published Docker image with the alias above. Run it on the server after a backup. The page has no access to Docker.

### From version 0.52 or older

- **The first start takes longer once,** because Arciva builds the indexes of the library again. With 300,000 photos on a Raspberry Pi 5 with SQLite, this took 18 to 39 seconds. Do not stop it meanwhile.
- **Computers that help** need the same version as the server. Update [them](helpers.md) too.
- **On a Mac,** there is no newer desktop package than v0.51.1 at the moment, see [macOS](desktop.md#macos). A Mac can still open Arciva in the browser.

### From version 0.49 or older

The supplied Compose file is stricter now. Before the restart in step 5:

- **Your data:** if you used the paths of the old file, or folders in `docker-compose.local.yml`, set the same folders as `ARCIVA_MEDIA`, `ARCIVA_LOGS` and `ARCIVA_DB` in `deploy/.env.arciva`, for example `ARCIVA_MEDIA=/media/jome/data/arciva/media`. Otherwise Arciva starts empty. The old data stays where it is. Check with `arciva config | grep -A1 "type: bind"`.
- **Owner of the files:** they belonged to root and now get the user `PUID`. With many photos, the first start takes some minutes.
- **Other devices:** port 8000 is only open for this computer. Use [Tailscale or HTTPS](installation.md#use-it-from-a-phone-or-another-computer), or set `APP_BIND=0.0.0.0`.
- **Secrets:** Arciva refuses to start with a `SECRET_KEY` that is short or from the template. A new one logs everyone out.
- **Password of the database:** if it is still `arciva`, Arciva does not start either. [Change it](#change-the-password-of-the-database).
- **Tracing:** Jaeger only starts with `--profile tracing`. Remove a `jaeger` part from `docker-compose.local.yml`.

The first account is the owner from now on, and only the owner can add accounts. Existing passwords stay valid. If yours has fewer than 12 characters, change it. The links of galleries still work, and are stored encrypted from now on.

### Check a download

The images and the desktop packages carry a signature that says which commit of this repository they were built from. Check it with the [GitHub CLI](https://cli.github.com/):

```bash
gh attestation verify oci://ghcr.io/jome92/arciva:latest --repo JoMe92/arciva
gh attestation verify arciva-linux-x64.tar.gz --repo JoMe92/arciva
```

The page of the desktop application has the [steps for Windows](desktop.md#check-the-package).

## Backup

Arciva [backs up its database every night](backup.md), and another computer can take over with that. The commands here make a full copy that also has the photos, for a place outside of your home.

A complete backup has three parts: the database, the photos, and your settings. Make it while nobody imports or edits.

```bash
arciva exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > arciva.sql
arciva run --rm --no-deps -T --entrypoint tar app czf - -C /data media > arciva-media.tar.gz
cp deploy/.env.arciva /path/to/backup/      # and docker-compose.local.yml, if you have one
```

These files contain everything: photos, accounts, and in the settings the key for all logins. Encrypt them before they leave the computer, for example with [age](https://age-encryption.org/), which asks for a passphrase:

```bash
for file in arciva.sql arciva-media.tar.gz deploy/.env.arciva; do
  age -p -o "/path/to/backup/$(basename "$file").age" "$file"
done
```

For regular backups, [restic](https://restic.net/) is better: it encrypts everything and only saves what is new. Keep one copy in another place, and one that the server itself cannot delete. Somebody who breaks in, or a program that encrypts your files for a ransom, would otherwise destroy the backups too. Write the passphrase down on paper: without it, a backup is worthless.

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

Whoever created the first account is the **owner**. Only the owner sees **Settings → Accounts of this server**, can add accounts there, lock and delete them, and set a new password for somebody who forgot it.

- **Lock:** logs the account out everywhere and keeps its photos. Its shared galleries cannot be opened until you unlock it.
- **Delete:** deletes the account and all of its photos for good, also those in shared galleries.
- **Change your password:** **Settings → Account**. All other devices are logged out.
- **Forgotten password of the owner:** set a new one on the server. It asks for the password twice and logs the account out everywhere.

  ```bash
  arciva exec app python -m backend.tools.set_password me@example.com
  ```

  In the [desktop application](desktop.md), the command is `arciva password --account me@example.com`, on Windows `arciva-server.exe password --account me@example.com` in the program folder. With `--remove-second-factor` after the email address, the account also gets rid of its second factor.

Passwords need at least 12 characters and must not be common ones. A few words in a row are easy to remember and hard to guess. After 10 wrong passwords within a minute, an account is blocked for a short time, but not on devices on which it was used before.

### Second factor

**Settings → Account → Second factor** asks for a code from your phone at each login. A stolen password is then not enough. You need an app for such codes, for example Aegis, 2FAS, or a password manager.

After you enter the first code, Arciva shows the recovery codes **only once**. Keep them somewhere safe away from your phone. Each one lets you log in once if you lose the phone. Choose **I have kept them** to finish setup. Until then, Settings stays open. If the server requires a second factor, this step comes before you can open Arciva.

### Devices and activity

**Settings → Account** lists the devices that are logged in. **Log out** ends the login of one of them, for example of a lost phone. **Recent activity** shows logins, wrong passwords and changes of the last 180 days. If you see something that you did not do, change your password.

## Change the password of the database

Installations up to version 0.49 often have the password `arciva`, with which Arciva does not start any more. The database itself runs, so you can change it. Create a new one with `openssl rand -hex 24`, then:

```bash
arciva exec postgres sh -c 'psql -U "$POSTGRES_USER" -c "\password" "$POSTGRES_DB"'
```

Enter the new one twice, put it into `POSTGRES_PASSWORD` and `DATABASE_URL` in `deploy/.env.arciva`, and run `arciva up -d --no-build`.

## Encrypt the disk

Arciva keeps photos and the database as normal files. The login does not protect them from somebody who takes the disk, or the whole Raspberry Pi. Encryption by the system does:

- **Windows:** [BitLocker or device encryption](https://support.microsoft.com/windows/device-encryption-in-windows-cf7e2b6f-3e70-4882-9532-18633605b7df)
- **macOS:** FileVault, in **System Settings → Privacy & Security**
- **Linux and Raspberry Pi:** a partition with LUKS for the data. `sudo cryptsetup luksFormat /dev/sdX1` **deletes everything on it**, so begin with an empty disk. After each restart, somebody has to enter the passphrase before Arciva can start.

## What Arciva cleans up itself

- Photos in the trash: after 30 days (`TRASH_RETENTION_DAYS`).
- Uploads that were never finished: after a day.
- Exports: after 24 hours (`EXPORT_RETENTION_HOURS`). The files are removed when the next export starts.

## Logs and monitoring

- `arciva logs app` shows requests and exports, `arciva logs worker` the processing of photos.
- `/data/logs/backend.log` holds the same for longer: up to five older files of 5 MB each.
- A slow [search by meaning](user-guide/suggestions.md#search-by-meaning) has one line for each step, beginning with `search` and four characters that belong to this search. Lines with `AI` are the time of Claude, Codex or TensorX, the others are that of your server. Your question is not in the log.
- `http://localhost:8000/health` answers while the app is running.
- [Tracing](learning/jaeger.md) shows how long each step takes. It is off, and has no login if you turn it on.
- The logs name photos and accounts by their ID, not by their names.

## Larger servers

Arciva decides by itself how much it does at the same time: one RAW photo to develop and two photos to import or export for every 4 cores and 6 GB of memory, up to four times as much. A Raspberry Pi 5 is the smallest step.

With Docker, `app` and `worker` get at most 6 GB each, so a server with more cores does not do more by itself. Raise the limit in `deploy/.env.arciva`, for example for 16 cores and 64 GB:

```bash
ARCIVA_MEMORY=24g
```

`WORKER_CONCURRENCY` sets the number of photos to import yourself. A file from an earlier version can contain `WORKER_CONCURRENCY=2`: remove the line, so that Arciva decides. To use other computers as well, connect them as [helpers](helpers.md).

## Security

The supplied files are closed at first: only this computer reaches Arciva, nobody reaches the database and the queue, and the programs run without the rights of root. The libraries that read photos run [on their own](architecture/adrs/ADR-0011-isolated-decoding.md), because prepared photos are the usual way to attack them.

Use [Tailscale or HTTPS](installation.md#use-it-from-a-phone-or-another-computer) as soon as other devices connect, install updates of the system and of Arciva, and make [backups](#backup) that the server cannot delete.

### On the internet

A server with a public address is found within hours, and passwords are tried all the time. If only your own devices need it, use Tailscale instead. Otherwise follow [A server on the internet](public-server.md), which has files for a rented server and for Fly.io. In short:

1. Only the proxy with [HTTPS](configuration.md#https) is reachable. Leave `APP_BIND` alone and `APP_ENV=prod`.
2. `ALLOWED_HOSTS` has your name, and `FORWARDED_ALLOW_IPS=*` is set, so that the limits count for each visitor and not for all together.
3. Every account has a long password of its own and a [second factor](#second-factor). `REQUIRE_SECOND_FACTOR=true` makes sure of that.
4. If people use it who do not know each other well, set `MAX_STORAGE_GB_PER_ACCOUNT` and `MAX_REQUESTS_PER_MINUTE`.
5. Let the system install its updates itself, for example with `unattended-upgrades`, and log in to the server with SSH keys only.
6. Look at **Activity of all accounts** from time to time.

There are four ways to combine your home with the internet. There is always one server, as two cannot share a library:

| Way | Good for | Keep in mind |
| --- | --- | --- |
| Server at home, reached with Tailscale | Your own devices. **Recommended** | Nobody else can open your galleries |
| Server at home, with a small proxy or tunnel on a rented computer | Galleries for others | Works only while the server and your connection are on. Your upload sets the speed |
| Server on a rented computer, your computers at home as [helpers](helpers.md) | A slow or changing connection at home | All photos are with the provider. You pay for the space, and originals go up and down again. You need a backup somewhere else |
| Server on a rented computer, [originals at home](home-storage.md) | The same, with your own NAS | New. Full size and exports need your connection at home |

How to set up a rented server is in [A server on the internet](public-server.md). The last three ways were not tried with a provider yet. App and worker need the same media folder, so both have to run on the same computer.

Do not offer Arciva to the public, where anybody can get an account. It is not made for that, and nobody independent has examined its security.

## Problems

| Problem | What to do |
| --- | --- |
| A container restarts again and again | `arciva logs app`. Often a setting is wrong: `SECRET_KEY` is missing, a path is not absolute, or `ALLOWED_ORIGINS` is no JSON list. |
| `Unknown host.` | The name in the address is missing in [`ALLOWED_HOSTS`](configuration.md#application). It is also needed for your own domain if it has no HTTPS, or if it is only opened with old browsers, such as Safari before 16.4. |
| "This request came from another website" | The proxy changes the header `Host`. It must pass it on as it is. |
| "Too many attempts" for everybody | Behind a proxy, `FORWARDED_ALLOW_IPS` is missing, or the proxy has a public address and needs `CLIENT_ADDRESS_HEADER`, see [Configuration](configuration.md#docker). |
| "This server requires a second factor" | `REQUIRE_SECOND_FACTOR` is on. Reload the page and set one up. |
| Uploaded photos never become ready | `arciva ps`, then `arciva logs worker`. Restart with `arciva restart worker`. Check the free disk space with `df -h`. |
| Uploads failed after a restart | Expected: a restart ends running uploads. Import the files again, finished ones are recognised. |
| "The storage with the originals is not connected" | Check the drive, for example with `ls /mnt/photos`, then `arciva restart app worker`. See [Originals on a NAS](network-storage.md#when-the-drive-is-gone). |
| Large files are refused | Raise `MAX_UPLOAD_MB`, and the limit of your proxy if it has one. |
| "Not authenticated" right after login | Plain HTTP with an address other than `localhost`, see [Installation](installation.md#use-it-from-a-phone-or-another-computer). |
| The page loads, but shows no data | See the log of `app`. Behind a proxy, check that it also forwards `/v1`. |
| The machine runs out of memory during an import | Set `WORKER_CONCURRENCY` to 1, and `AI_PHOTOS_AT_ONCE` to 2 if the AI functions are on. |
| All photos are missing after a change | The app started with other folders. Stop it, and compare `ARCIVA_MEDIA`, `ARCIVA_DB` and `docker-compose.local.yml`. The old data is still in the old place, see [From version 0.49 or older](#from-version-049-or-older). |

If this does not help, open an [issue](https://github.com/JoMe92/arciva/issues) with the version, the relevant log lines and what you did. Remove passwords and email addresses first.
