# The application in the cloud, the originals at home

## In short

- **Recommended:** one server in the cloud, and a storage agent at home that calls it. The NAS never gets a connection from outside.
- **Not recommended:** connecting the NAS to the cloud as a network drive. It hangs with every problem of the connection, and a server that was taken over could delete everything.
- **The most important rule:** the agent decides itself what it does. It can add, read, move and put aside. It cannot overwrite, delete at once, or run anything.
- **Cost:** about $20 to $40 a month at Fly.io, almost independent of the size of the library.
- **Before anything is public:** the open points of part 0, see [security.md](security.md#what-is-there-and-what-is-missing).

## Which way is right for whom?

| | A. Server at home | B. Network drive over a VPN | C. Everything in the cloud | **D. Agent at home** |
| --- | --- | --- | --- | --- |
| How | Own devices with Tailscale, galleries through a proxy or tunnel | The cloud mounts the folder of the NAS over WireGuard | Volume or object storage, the NAS only gets a copy | The agent calls the server and carries files |
| Exists | Yes | Untried | Partly. Object storage is not supported | No |
| Works while the home is offline | No | Browsing, but programs can hang | Yes | Browsing, editing, uploads |
| Full size | Fast at home | Slow | Fast | As fast as the upload at home |
| Server is taken over | Everything at home is open | **All originals can be read, changed and deleted** | The same, and the copy at home if it follows deletions | Previews are lost to others, originals stay |
| Way into the home network | None with Tailscale | Yes, the VPN | None | None |
| Monthly cost of 1 TB of originals | Power | Little | $20 (object storage) to $150 (volume, but 500 GB is the limit) | Little |

**A stays the recommendation for own devices only.** D is for those who share with others, whose connection at home has no address of its own, or who do not want their home to answer to the internet at all.

Why not B: NFS repeats a request forever if the drive does not answer. The other setting gives up, but can damage files without a message. NFS also believes the other side which user it is. A VPN protects the way, not the drive from the server at its end.

A mix of A and D is possible later: the same agent could serve a second, read-only copy. This is the "hosted copy for looking" in [several-computers](../several-computers/design.md#not-built-a-hosted-copy-for-looking). D is the larger step, because the cloud is the server there and not a copy, so there are never two sides that change the same photo.

## Architecture

```
  Phones, computers, visitors
            │ HTTPS
            ▼
┌───────────────────────── Cloud ──────────────────────────┐
│ Arciva server, one process, one machine                  │
│ database · previews · new uploads · cache of originals   │
└──────────────▲────────────────────────────▲──────────────┘
               │ HTTPS, started at home     │ HTTPS, started at home
┌──────────────┼──────────── Home ──────────┼──────────────┐
│       Storage agent                Helper (optional)     │
│       own user, no open port       develops, exports     │
│              │                                           │
│       NAS: originals, .xmp, removed photos, backups      │
│              └─ snapshots, made by the NAS itself        │
└──────────────────────────────────────────────────────────┘
```

### Where the data lives

| Data | Cloud | Home | If it is lost there |
| --- | --- | --- | --- |
| Originals and `.xmp` | Until they are at home, then only a small cache | **The one place** | Backup of the NAS |
| Database: accounts, projects, edits, faces | **The one place** | A copy every night | Restored from home, at most a day is missing |
| Masks of edits | **The one place** | A copy every night | The same |
| Previews up to 2048 pixels | Yes | No | Made again from the originals |
| Developed RAW photo with all pixels | In the cache | Can be made there | Made again |
| Exports | For 24 hours | No | Made again |
| `SECRET_KEY` | In the secrets of the provider | Written down by the owner | All devices have to be connected again |

The folder at home looks exactly like `ORIGINALS_DIR` today: `<account>/<year>/<month>/<name>`, the mark `.arciva-originals` and `backups`. So a server at home can take over with `arciva restore`, without the cloud and without a conversion. **This is the emergency exit, and the reason why nobody is bound to a provider.**

### The storage agent

It is a further mode of the program that is there already, beside `arciva helper`. It has little code of its own, no database and no open port. One computer can be both.

| Where it runs | Good | Keep in mind |
| --- | --- | --- |
| **Container on the NAS** (recommended) | No password for a network drive, fast | The NAS has to run containers |
| Raspberry Pi or mini PC beside it | Works with every NAS | Needs a user of its own on the NAS, with access to one folder only |
| Workstation | Nothing to buy | Originals are only there while it is on |

It differs from a helper:

| | Helper | Storage agent |
| --- | --- | --- |
| Has something of value | No, only files for its current work | **Everything** |
| Trusts the server | Yes, it does what it gets | **No, it checks every order** |
| Version | The same as the server | Must work with older and newer servers, as they are not updated together. The protocol has a number of its own, and each side speaks the last two |
| How many | Any number | One for each library. A second one for a copy is possible later |

### Orders

The agent asks for work with a request that stays open for up to 20 seconds, like a helper. It gets one of these orders. There is no other.

| Order | What the agent does | What it refuses |
| --- | --- | --- |
| `store` | Fetches a file, writes it beside its place, compares SHA-256, renames it, reads it again and confirms | A name that exists, also with other upper and lower case. A type that Arciva does not know. Less free space than its reserve |
| `read` | Sends an original | More than its limit for a day |
| `move` | Renames within the folder, after a corrected date | A target that exists |
| `note` | Writes the `.xmp` file beside a photo, keeps earlier versions for 30 days, and always the last ten | More than 1 MB, any other kind of file |
| `put_aside` | Moves a photo to `removed/`. **It is deleted by the agent itself, 30 days later** | More than its limit for a day, until somebody at home agrees |
| `check` | Reads files again and reports missing or changed ones | – |
| `backup` | Fetches the backup of the night and reads it again | Replacing or deleting an older one |
| `export` | Stores a finished export in `arciva-exports/<account>` | A name that exists, an archive with anything but photos and PDF files |

Each order has a number, an end, the file, its size and its SHA-256. Paths are relative and go through the same check as in `storage.py`: no `..`, no link, nothing outside the folder. The limits are in a file at home. **The server can see them, but not change them.**

### Large files

Orders and files use separate requests. A file goes in pieces of 8 MB that can be repeated, so an interrupted 400 MB file does not start again. Pieces also fit through proxies that limit a request, such as 100 MB at Cloudflare. At most four files travel at the same time, and one that somebody waits for goes first.

## What happens

### A new photo

1. Phone or browser uploads to the cloud, as today. The photo is there at once, with the picture of the camera.
2. The server writes a `store` order. The photo is marked **"On its way home"**.
3. The agent stores it and confirms with a signature over name, size and SHA-256.
4. The server compares, and marks the photo **"At home"**. It deletes its copy when the RAW photo is developed as well, but not before 24 hours have passed.

If the agent is away, photos wait in the cloud. The space for them is limited: at 80 % the owner is warned, at 95 % no more uploads are accepted. **Nothing that has not arrived is ever deleted to make room.**

> Until step 3, the photo is on a single disk. Fly.io does not copy volumes to a second computer. So the page says when a memory card may be erased: when all photos of an import are at home.

### 2,000 RAW photos from a memory card

54 GB would need about 3 hours with an upload of 40 Mbit/s. At home, the long way is not needed:

1. The card is copied into the folder `arciva-incoming` on the NAS.
2. The agent makes the previews and develops RAW photos there, asks the server for the place of each photo, and moves it.
3. Only previews and data go up: about 1 GB, so 3 to 4 minutes on the line. Developing takes as long as today.

A page from the internet cannot upload to a computer at home directly: browsers block that. So this way needs the folder or the program.

### Looking and editing

| Action | Needs the home? |
| --- | --- |
| Library, projects, search, rating, map, galleries | No |
| Editing with sliders | No, it shows the 2048 preview |
| Zoom to all pixels | Yes, once. 27 MB need about 5 seconds with 40 Mbit/s. Then it is in the cache |
| Export of a few photos | Yes. A helper at home can calculate it, and only the result goes up |
| Download of a whole project | Yes, at the speed of the upload. 10 GB need over half an hour |
| Videos | Yes, unless a smaller version is made, which is not planned here |

Whoever is at home and exports 500 photos sends them up and down again. An export into a folder of the NAS avoids that, and belongs to part 4.

### Deleting

Three nets, one behind the other:

1. The trash of Arciva, 30 days, as today.
2. `removed/` at home, another 30 days. The server can ask to put aside, and cannot shorten the time.
3. Snapshots of the NAS, which neither the server nor the agent can delete.

The normal limit is 200 photos or 2 % of the library a day, whichever is more. Above it, the agent waits until somebody at home agrees, in the window of the program or with `arciva storage agree`.

This also means: somebody who must delete a photo quickly has to do it at home as well. The page says when a photo will be gone for good.

## What happens when something fails

| Failure | What users notice | What happens |
| --- | --- | --- |
| Home offline | "The storage at home has not answered since 14:20." Full size and exports wait | Orders wait in the database, in order |
| Offline for days | A warning, before the space runs out | At 95 % no new uploads |
| Agent stops while it writes | Nothing | The unfinished file has another name. The order is repeated, and a file that is there already with the same SHA-256 counts as done |
| Confirmation is lost | Nothing | The same |
| Drive of the NAS is gone | As offline | The mark is missing, so the agent writes nothing |
| Damaged original at home | A list in the settings | `check` reads everything once in three months. The file comes back from a snapshot or a backup |
| Machine in the cloud is lost | Arciva is down | New machine, last backup from home. **Photos that were not home yet are lost**, unless the phone still has them |
| Provider is gone or closes the account | Arciva is down | A server at home takes over the folder |
| Two servers after a restore | The old one accepts no changes | The mark in the folder names the server. The agent works only for that one |
| Agent is broken or replaced | As offline | New code, same folder. The old key is removed |

## What has to change in Arciva

Today, `path_from_key` turns the name of an original into a path, and the caller opens it. These callers have to be able to wait, or to get "not here now":

| Kind | Where | New behaviour |
| --- | --- | --- |
| Read, somebody waits | `routers/assets.py`, `services/galleries.py`, `derivatives.find_full_size` | From the cache, else fetched. After a few seconds, the page shows that it is on its way |
| Read, in the background | `raw_development`, `renderings`, `export_jobs`, `photo_merges`, `lost_previews`, `worker` | Fetched first, or done by a helper beside the NAS |
| Write | `original_places`, `annotations`, `services/moving/arrival.py` | Becomes an order |
| Delete | `trash.py` | `put_aside` |
| All files at once | `originals_archive`, `project_backup` | Done at home, or one after the other |

This was built in another way than first planned, because much of this code runs in threads and knows no database:

- An original keeps its key on the server, whether the file is there or not. If only home has it, a small file beside its place says so: `.<name>.at-home`, with size and SHA-256.
- `path_from_key` then raises `OriginalAtHome`. `await home_files.bring(storage, key)` waits for the file, and returns its path at once if it is there. Without a storage at home, nothing changes.
- API and worker are different processes, so a wish for a file is a file as well, below `media/home-storage/wishes`.
- There is no table of orders. They follow from the photos and the table `home_copies` (key, size and SHA-256 at home, when it was checked, whether the server has the file too). `storage_agents` has the public key, the last contact, and the limits as reported.
- After a restore or a move, the server does not know what is at home. It asks with `check` for each photo by its name, and adopts what is there.

Object storage is not needed for this. It could hold uploads until they are home, which would close the gap of the single disk. This is left for later, because it brings a second kind of storage and another login.

## The settings

**Settings → Devices** shows the storage beside the helpers:

```
Storage at home                                   ● Connected
NAS in the study · 1.4 TB used, 2.6 TB free
12,408 originals at home · 36 on their way · about 9 minutes
Last backup at home: tonight, 03:12, read again

```

It is connected like a helper: a code from the settings, typed at home. In addition, both sides show the same six words, and somebody compares them. So nobody in between can take the place of the server at the first contact.

What only home may change, such as the limits, can be seen here, but is changed with `arciva storage` there.

In the grid, photos that are not home yet have a small mark. An import ends with "All 240 photos are at home. You can erase the card."

## An example with Fly.io

Nothing in the agent is made for a certain provider. A small rented server with Docker does the same.

| Part | Choice | Why |
| --- | --- | --- |
| Machine | One, always on | Two cannot share a library. The open request of the agent would keep it awake anyway |
| Process | One without Redis (`REDIS_URL` empty) and with SQLite | Volumes belong to one machine. Fewer parts, fewer updates |
| Volume | 30 to 50 GB, with a fixed limit for growing | Database, previews, uploads, cache |
| Address | `[http_service]` with `force_https`, own domain, `ALLOWED_HOSTS` set | The health check has to send this name as `Host` |
| Organisation | One of its own, for Arciva only | All applications of an organisation share a private network |
| Region | The nearest one, in the EU for people in the EU | Speed and law |
| Pauses | `idle_timeout` above 20 seconds | Otherwise requests of the agent are cut off |

Monthly cost, with prices for the US from December 2026. Europe is somewhat higher:

| | Small, 2 GB | Comfortable, 4 GB |
| --- | --- | --- |
| Machine `shared-cpu-2x` | $13.39 | $25.39 |
| Volume | 30 GB: $4.50 | 50 GB: $7.50 |
| Snapshots, first 10 GB free, at most | $1.60 | $3.20 |
| Traffic out, 50 GB | $1.00 | $1.00 |
| **Together** | **about $20** | **about $37** |

Tried in a virtual machine with the settings of `deploy/fly.toml` and 24 photos of 17 megapixels, see [research.md](research.md#what-was-tried): 4 GB are enough for everything, with 1.8 GB to spare. 2 GB are enough without recognition. With it, only 0.2 GB were left, and in one of three runs the system ended the server. So choose 4 GB, or leave recognition to a helper at home.

20,000 photos need about 10 GB of previews without the large picture of RAW photos, which is only in the cache.

## Decisions

| Question | Answer | Why |
| --- | --- | --- |
| Who is the server? | The cloud | Two servers would need rules for conflicts |
| Who starts the connection? | The home | No open port, works behind every router |
| Tunnel or VPN needed? | No | HTTPS is enough. A VPN would open more than the eight orders |
| Password or key for the agent? | A key that never leaves the home | The proxy of the provider sees all requests. A password in them could be used by others |
| Encrypt originals so that the server cannot read them? | No | Developing, exports, search and sharing happen on the server |
| Encrypt the backup at home? | Optional | It is in a safe place, and a lost key would make it useless |
| Mobile app talks to the home directly? | Not in this change | Needs a certificate at home |
