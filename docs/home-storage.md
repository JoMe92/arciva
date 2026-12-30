# Originals at home, Arciva somewhere else

Arciva can run on a rented server while your originals live at home, for example on a NAS. A small program at home, the **storage**, fetches them from the server. Nothing has to be opened in your home network.

> This way is new. It was tested with automatic tests, but not yet with a real NAS and a real provider. Keep your present copy of the photos until you have used it for some weeks.

Is this right for you?

| You want | Use |
| --- | --- |
| Arciva on your own devices only | A server at home with [Tailscale](installation.md#use-it-from-a-phone-or-another-computer). It is simpler and cheaper |
| The originals of a server at home on a NAS | [Originals on a NAS](network-storage.md) |
| Only galleries on the internet, and Arciva at home | A [gallery host](gallery-host.md) |
| Galleries and library reachable for others, originals at home | **This page** |

## What is where

| | Server | Home |
| --- | --- | --- |
| Originals and `.xmp` files | For a while, or all of them. You choose | **All** |
| Accounts, projects, edits, lookup tables, music | **Yes** | A backup every night |
| Previews up to 2048 pixels | Yes | No |

The folder at home has the same structure as that of a server: `<account>/<year>/<month>/<name>`. You can open and copy the photos there with any program. Do not rename or change them.

| When home is off | |
| --- | --- |
| Library, search, projects, ratings, editing, galleries | Go on |
| Uploads | Go on. The photos wait on the server, as long as it has space |
| Full size, exports, downloads | Only for photos that the server has at the moment |

## Set it up

You need:

- a server with an address that begins with `https://`,
- a computer or NAS at home that is always on, with a folder for the originals,
- the same version of Arciva on both. Small differences do no harm.

**Which computer?** Best is the NAS itself, if it can run containers. Otherwise, take a Raspberry Pi or mini PC beside it, and give it a user of its own on the NAS that can open only this folder.

### 1. Start the storage

With Docker, get [`docker-compose.storage.yml`](../deploy/docker-compose.storage.yml) and write a file `.env` beside it:

```bash
ARCIVA_PHOTOS=/volume1/photos/arciva   # an empty folder, or that of an earlier server
PUID=1000                              # who the folder belongs to
PGID=1000
TZ=Europe/Berlin
```

The image is private at the moment, so [log in first](installation.md#option-b-use-the-published-image). Then:

```bash
docker compose -f docker-compose.storage.yml up -d
```

It says that it waits for `arciva storage connect`.

Without Docker, use the [desktop application](desktop.md): `arciva storage connect …` as in the next step, then `arciva storage`.

### 2. Connect it

Open Arciva at the address the storage can reach. If the desktop application has no address for other devices, check [Settings → Server → Phone and other devices](desktop.md#phone-and-other-devices). Connecting storage leaves that setting unchanged.

1. On the server, choose **Settings → Server → Devices → Show devices → Connect a storage…**. Enter your password, and choose **Show the code**. A command appears. It works once, for 10 minutes.
2. Run it at home. With Docker, put this in front, and use `/photos` as the folder:

   ```bash
   docker compose -f docker-compose.storage.yml run --rm storage \
     storage connect --server https://photos.example.com --code ABCD-EFGH --folder /photos
   ```

3. Both sides show **six words**. Compare them. Answer `yes` at home, and choose **They are the same** on the server.

The words prove that nobody is between both, not even the provider of a proxy. If they differ, end the connection.

Now all originals go home, the newest first. The page **Devices** shows how many are on the way.

### 3. Decide what the server keeps

At first, the server keeps all originals as well. That is the safest way, but needs the space twice.

With **Keep originals only at home**, an original leaves the server a day after it has arrived at home, once the storage has read its file again. While the storage is away, nothing leaves. It comes back when somebody needs all of its pixels, and leaves again a day after its last use. If less than a fifth of the disk is free, this happens after 10 minutes.

**The drive at home is then the only place of your originals.** Turn on the snapshots of your NAS, and make a copy of it, best in another house.

## Import many photos at home

A memory card with 50 GB needs hours to go up. So copy it into a folder at home instead:

1. Copy the photos into `arciva-incoming`, in the folder of the originals. Folders in it are fine, and Arciva remembers them.
2. Wait. After about half a minute without a change, the storage reads the photos, makes the previews, and sends only these to the server, about 1 % to 5 % of the size. Then it moves each photo to its place.

`arciva storage status` shows how many are left, and why one was not taken.

- If the server keeps all originals as well ([step 3](#3-decide-what-the-server-keeps)), they follow in the background, within the limit for reading. Only with **Keep originals only at home** do they stay at home.
- Photos go to the owner of the server. For another account, use a folder with `@` and the name that this account has in the folder of the originals: `arciva-incoming/@anna`.
- A photo that is in the library already goes to `arciva-removed`. If only the picture is the same, but not the file, it goes to `arciva-twice`, where nothing deletes it.
- Files that are no photos or videos stay where they are.
- Do not copy anything directly into the folders of the accounts. Arciva does not look there.

Developing RAW photos needs 3 GB of memory. For large ones, set `ARCIVA_MEMORY=4g` in `.env`.

## Export to a folder at home

If a storage is connected, the export window has the choice **Store on the storage at home**. The files are then in `arciva-exports/<account>`, and are not downloaded. Nothing deletes them there.

## What the server may do at home

The storage does not trust the server. If somebody breaks into the server, your originals are still safe:

- It knows only eight orders: store, read, move, write an `.xmp` file, put aside, check, fetch a backup, store an export. It never runs a program that the server names.
- It never replaces an original, and never leaves its folder.
- Deleted photos go to `arciva-removed/<day>`. **The storage** deletes them after 30 days. The server cannot make this shorter.
- Earlier versions of the `.xmp` files stay in `arciva-removed/xmp` for 30 days as well.
- It works only within limits that can be changed at home only.

| Limit | At first | Change it |
| --- | --- | --- |
| Originals that the server may read on a day | 20 GB | `arciva storage limits --read-gb-a-day 100` |
| Photos that it may put aside on a day | 200, or 2 % of all if that is more | `--aside-a-day 500`, `--aside-percent 5` |
| Space that stays free | 5 GB | `--reserve-gb 50` |

If you delete more photos than that, the rest waits. The settings say so, and `arciva storage status` as well. If it was you, allow it for a day: `arciva storage agree`. If it was not, turn off the storage and look at **Settings → Account → Recent activity**.

**What this does not prevent:** whoever takes over the server sees all previews and accounts, and can read originals within the limit.

**Protect the storage as well.** Its backups have the whole database: accounts, places and faces. So only you should be able to open the folders `arciva-backups` and `storage`.

## Commands

With Docker, put `docker compose -f docker-compose.storage.yml exec -u 1000 storage python -m backend.desktop storage --data-dir /data` in front, with the number from `PUID`, instead of `arciva storage`.

| Command | What it does |
| --- | --- |
| `arciva storage` | Runs until you end it |
| `arciva storage status` | State, last contact, backups, warnings |
| `arciva storage limits` | Shows or changes the limits |
| `arciva storage agree` | Lets the server put aside what waits, within a day. `--number 50` for fewer |
| `arciva storage agree --backups` | The library really has far fewer photos now, so old backups may go |
| `arciva storage check` | Reads all backups again |
| `arciva storage connect`, `words-match`, `disconnect` | Connects, confirms the words later, ends the connection. All files stay |

What was done with which photo is in `storage/journal.log` in the data folder.

## If the server is gone

At home, you have all originals and the backups of the server in `arciva-backups`. You also need the `SECRET_KEY` of the server, so [keep it](backup.md#keep-the-key) somewhere else.

**On a computer at home:** follow [Take over with another computer](backup.md#take-over-with-another-computer), with the folder of the storage as `ORIGINALS_DIR`. This needs no internet. End the storage first, as the folder belongs to the new server from then on.

**On a new rented server:**

1. Install Arciva there with the same `SECRET_KEY`, but do not start it.
2. Copy the newest folder from `arciva-backups`, and the folders `edits`, `lookup-tables` and `sounds` beside it, into one new folder on the server. The last two are only there if you have used lookup tables or music.
3. Bring it back with `--from` and this new folder, see [Backup](backup.md#take-over-with-another-computer). The command lists all originals as missing. That is right, as they are at home.
4. Start Arciva, and log in with your old password. The page **Devices** shows the storage as **Not there**.
   - If the new server has **the same address** as the old one, the storage connects again by itself. This can take a few minutes.
   - With **a new address**, run `arciva storage disconnect` at home. It cannot tell the old server any more, which is fine. Then choose **Replace** in the menu of the storage on the page, and connect with the same folder. The program can keep running meanwhile.
5. The server asks for each photo whether it is there, and makes the previews again. For this, all originals come up once, within the limit for reading. Raise it for this time.

## Move an existing server

### From home to a rented server

Your originals stay where they are.

1. Update the server at home. The new one needs the same version or a newer one.
2. Choose **Back up now** on the page of the devices.
3. On the new server, bring the backup back as in steps 1 to 3 [above](#if-the-server-is-gone).
4. Copy the folder `derivatives` of the media folder to the new server as well, for example with `rsync`. It has the previews. Otherwise, all originals have to come up once.
5. Stop the server at home. Start the new one.
6. Connect the storage at home with the folder that has the originals, and add `--take-over`. From then on, the old server would no longer change anything there.
7. Open some photos in full size. Only then delete the old server.

Afterwards, install the app on the phone again with the new address, and connect helpers again.

### From a rented server to your home

1. Wait until the page **Devices** shows that all photos are at home, and choose **Back up now**. Wait until the storage has this backup.
2. Stop the rented server, then the storage.
3. Take over at home as described [above](#if-the-server-is-gone).

## Several storages

Connect a second storage with **Connect another**, for example in another house, for one more copy. It gets everything the first one gets. The server fetches originals only from the first, so photos that are only at home go to the second one by way of the server.

A [helper](helpers.md) on the same computer as the storage takes originals directly from the folder. If it is another computer that can open the folder, tell it once: `arciva helper --originals /mnt/photos`.

## Problems

| Problem | What to do |
| --- | --- |
| The server does not answer | Open its address in a browser at home. The storage tries again by itself |
| The clock is wrong | Requests are only valid for some minutes. Turn on the automatic time on both sides |
| The folder is not there | The drive is not connected, or it is another folder. The storage recognises its own by the file `.arciva-originals` |
| Another server uses this folder now | Somebody has run `arciva restore` or `--take-over` with it. If that was wrong, disconnect and connect again with `--take-over` |
| Too little free space | Nothing is stored any more. Free some space, or change `--reserve-gb` |
| A photo is missing or damaged at home | The settings name it. If the server still has it, it sends it again. Otherwise copy it from your backup into `arciva-incoming` |
| The log says that another file has this name | The server knows an older state, for example after it was restored. Nothing at home was changed. Copy the photo into `arciva-incoming` if it is missing in the library |
| It needs an update | Update the older side |
| Something else | `storage/storage.log` in the data folder |
