# Backup, and another computer that takes over

Arciva backs up its database by itself every night. While photos are imported, it waits for a pause, for at most three days. If the server breaks, another computer goes on with the last backup.

## What a backup contains

| Part | In the backup? |
| --- | --- |
| Projects, ratings, edits, people, galleries and accounts | Yes |
| Masks of edits, and lookup tables | Yes |
| Music for films | Yes, if the backups are on another drive or you have a [storage at home](home-storage.md). Otherwise only its title: upload the same file again, and your films have it back |
| Photos | **No.** Back up their drive yourself, for example with the backup of the NAS |
| Previews | No. Arciva makes them again |
| `SECRET_KEY` | No. [Keep it yourself](#keep-the-key) |

A backup counts only after it was copied, compared and checked. If an attempt fails, the earlier ones stay.

**Settings → Server → Devices → Show devices → Backup** shows the owner the last good one and what went wrong. **Back up now** makes one at once, for example before an update.

## Where backups are

- **With [a drive for the originals](network-storage.md):** in the folder `arciva-backups` on it. There is nothing to set.
- **Without one:** in `backups` in the media folder, on the same disk as Arciva. This helps against mistakes, but not when the disk breaks. The page warns about it, unless a [storage at home](home-storage.md) has a copy.
- **Another folder:** set `BACKUP_DIR`, see [Configuration](configuration.md#files). The folder has to exist. With Docker, add it to `app` and `worker` like the folder for the originals.

On another drive, Arciva keeps the last backup of 7 days, 4 weeks and 6 months. On its own disk it keeps 3.

The backups are not encrypted, and contain all accounts. Give nobody else access to the folder. Also keep a copy in another place, see [Operations](self-hosting.md#backup).

If the [originals are at home](home-storage.md), the storage there also fetches each backup and decides itself which ones it keeps, so nobody can delete them from the server.

## Keep the key

Save `SECRET_KEY` from `deploy/.env.arciva` in a password manager. In the desktop application, it is the file `secret.key` in the [data folder](desktop.md#data). It is not in the backup on purpose: whoever finds the drive cannot use it to log in.

Without the key you still get everything back, but everybody has to log in again, helpers have to be connected again, and second factors have to be set up again.

## Take over with another computer

The new computer needs the same version of Arciva or a newer one, the key, and the drive with the originals. Linux, Windows and macOS can take over from each other, with PostgreSQL or without.

1. Install Arciva, but do not start it. Set the same `SECRET_KEY`. Connect the drive with the originals and set `ORIGINALS_DIR` ([how](network-storage.md)). Do not run `move_originals`.
2. Bring the backup back:

   ```bash
   # Docker
   arciva up -d --wait --no-build postgres redis
   arciva run --rm app python -m backend.tools.restore_backup

   # Desktop application
   arciva restore

   # Without either, in the project folder
   python -m backend.tools.restore_backup
   ```

3. Start Arciva. Photos can be opened at once, and previews appear one after the other, the newest first.
4. Open Arciva at the address of the new computer, also in the app on the phone. Connect the helpers again if the address has changed.

`--list` shows all backups. `--from FOLDER` uses another one than the last. `--replace` is needed if this Arciva already has accounts. What it had before is then kept as `before-restore-….db` in the media folder.

### What is lost

Everything that changed after the last backup, with one exception: photos that were imported since then are on the drive, so Arciva finds them and imports them again. Their ratings and edits are gone. If a day is too much, set `BACKUP_INTERVAL_HOURS=1`.

The command itself takes seconds: 9 for 30,000 photos on a Raspberry Pi 5 with the originals on its own SSD. A NAS takes longer to list its files.

The command names originals that the backup knows but the drive does not have.

### If the old server comes back

It notices that another computer has taken over the drive. It then shows its photos, but accepts no changes and makes no backups. Turn it off. To use it again, let it take over with `--replace`.

This works only with a drive for the originals. Without one, both servers have their own photos and do not know of each other.
