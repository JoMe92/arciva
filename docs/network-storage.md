# Originals on a NAS or another drive

Arciva can keep the originals on a network drive (NAS) or a USB disk, and everything that has to be fast on the disk of the server:

| On the server, best on an SSD | On the other drive |
| --- | --- |
| Database, previews, masks of edits, lookup tables, uploads that are not processed yet | Originals, and the `.xmp` files of RAW photos |

Browsing, searching and the normal view need only the server. The other drive is used for imports, full size, RAW profiles and exports. It needs no SSD. Connect both by cable.

If at least 10 GB are free on the server, it also keeps a copy of each new RAW photo until it is developed, so that nothing has to be loaded from the other drive again. These copies in `media/fresh` disappear by themselves.

The desktop application can keep its [database on another disk](desktop.md#database-on-a-faster-disk) than the rest of its data. The database must never be on a network drive.

Previews need about 0.5 MB for a JPEG and 5 MB for a RAW photo.

## 1. Connect the drive

Arciva does not connect drives itself. It gets a folder that the operating system provides.

**NAS with NFS (Linux):** share a folder on the NAS for the address of the server only, with write access for the user that runs Arciva. Then, on the server:

```bash
sudo apt install nfs-common
sudo mkdir -p /mnt/photos
echo '192.168.1.20:/volume1/photos /mnt/photos nfs rw,hard,noatime,_netdev,nofail 0 0' | sudo tee -a /etc/fstab
sudo mount /mnt/photos
touch /mnt/photos/test && rm /mnt/photos/test
```

**USB disk (Linux):** use a file system such as ext4, and connect it by its UUID (`lsblk -f`):

```text
UUID=…  /mnt/photos  ext4  defaults,noatime,nofail  0  2
```

## 2. Tell Arciva

Make a [backup](self-hosting.md#backup) and stop Arciva first.

### With Docker

Add the folder to **both** `app` and `worker` in `deploy/docker-compose.local.yml`:

```yaml
      - /mnt/photos:/data/originals
```

The folder has to belong to the user `PUID` from `deploy/.env.arciva`, because Arciva does not run as root. New files can be read by this user and the group `PGID` only.

Set `ORIGINALS_DIR=/data/originals` in `deploy/.env.arciva`, and run:

```bash
arciva down
arciva run --rm app python -m backend.tools.move_originals
arciva up -d --no-build
```

Docker connects the drive when the containers start. If it was gone at that time, restart them once it is back: `arciva restart app worker`.

### Without Docker

Set `ORIGINALS_DIR=/mnt/photos` in the environment of the API and the worker, and run this in the project folder with the same environment:

```bash
python -m backend.tools.move_originals
```

### What the command does

It copies the originals, compares each copy with its original, and marks the folder with the file `.arciva-originals`. Run it even if you have no photos yet: without the mark, Arciva does not use the folder. After an interruption, run it again.

Nothing is deleted. The old files stay in `originals-before-move` in the media folder. Delete them when everything works and you have a backup.

It stops if the folder is on the same disk as the previews, because the drive is then probably not connected. `--same-disk` allows it.

## Folders and names

Every account has a folder with the first part of its email address. In it, photos are sorted by the month in which they were taken:

```text
jonas/
  2024/
    07/
      DSCF1234.JPG
      DSCF1234.RAF
      DSCF1234.RAF.xmp
      DSCF1234-1.JPG
  undated/
    scan.jpg
```

- Files keep their name. Characters that some drives do not accept become `_`.
- If another photo in the month has the same name, a number is added. RAW and JPEG of a shot get the same one.
- Photos without a capture date are in `undated`.
- When you correct a capture date, the file moves to the right month within a minute.

You can open and copy the files with any program. Do not rename, move or change them there: Arciva would not find them any more.

### Photos of earlier versions

Until now, files were named after their checksum. They stay that way and go on working until you sort them. Make a [backup](self-hosting.md#backup), and with Docker run:

```bash
arciva down
arciva run --rm app python -m backend.tools.arrange_originals
arciva up -d --no-build
```

Without Docker, stop the API and the worker, and run `python -m backend.tools.arrange_originals`. Files are only renamed, which needs no additional space. After an interruption, run it again.

If you also want to bring the photos to another drive, do that first.

## When the drive is gone

**Settings → Storage of the originals** shows whether the drive is connected, and to the owner of the server also the folder. **Settings → Storage** shows how much is free. Without the drive:

- You can go on browsing, searching, rating and editing.
- Uploads are accepted. The photos wait on the server and are processed when the drive is back.
- Exports, downloads and full size say that the storage is not connected.
- Photos in the trash are not deleted for good.
- Ratings are stored in Arciva. The file of the photo gets them with the next change.

Arciva also notices when another drive is connected at the same place, or when `ORIGINALS_DIR` is missing.

## Backup

RAID is no backup. Arciva puts a [backup of its database](backup.md) into `arciva-backups` on the drive every night. So use the backup of the NAS for the whole drive, including the hidden file `.arciva-originals`.

## Move to a new server

Let the new server [take over with the last backup](backup.md#take-over-with-another-computer). The old one then notices that the drive is not its own any more, and accepts no changes.

You can also stop the old server and copy its database and whole media folder. Never let two servers use the same drive. If the new server has no file `originals-location` in the media folder, the command above needs `--adopt`, and the old server stops writing.
