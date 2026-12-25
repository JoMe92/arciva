State of the research: 25 December 2026, for version 0.50.0. Built since then: helpers for developing and recognition, the backup every night and taking over, see [tasks.md](tasks.md). This page says how it was planned; the specifications in `openspec/specs` say how it is. How others do it, and what was tried, is in [research.md](research.md).

## In short

| Question | Answer |
| --- | --- |
| Can the workstation do the heavy work, and the Pi do it when the workstation is off? | Yes. It needs no action when switching the workstation on or off. |
| Can several computers share the work? | Yes, photo by photo. Each one fetches the next photo when it has a free place, so the least busy one gets it. |
| Do all computers need access to the NAS? | No. Only the server does. Helpers get each file from the server. |
| Does the database belong on the NAS? | Not in a shared folder. It stays on the SSD of the computer that is always on, with a backup on the NAS every night. |
| Can a second Pi take over if the first one fails? | Yes, with one command. At most the last 15 minutes are lost. Safe automatic takeover needs three computers that are always on. |
| Does the graphics card help? | For recognising people and things, yes. Not for developing RAW photos, as that code runs on the processor. |
| New dependencies | None on the server, except `pg_dump` in the image for the backup of PostgreSQL. Helpers with a graphics card need an addition to ONNX Runtime. |
| What limits the speed with a fast workstation? | The network. One gigabit carries about four RAW photos per second, and each one passes the port of the Pi several times. |

**Recommendation:** one server, many helpers. The Pi (later the mini PC) stays the only computer with the database. The workstation runs a small part of Arciva that asks the server for work. Start with developing and recognition: these are most of the work after an import, and both are already separated from the rest of the code.

**Do first:** the nightly backup of the database to the storage. Today, edits exist only in the database, not on the NAS.

## The goal

| Computer | On | Task |
| --- | --- | --- |
| NAS or disk | Always | Originals with their `.xmp` files, backups |
| Raspberry Pi | Always | Server: address for phone and browser, database, previews, light work |
| Mini PC, later | Always | Helper, or better: the new server, with the Pi in reserve |
| Workstation with graphics card | When there is much to do | Helper for heavy work |

A day with it: 2,000 RAW photos come from a shoot. The user switches the workstation on and imports. All photos appear with the picture of the camera. The workstation develops and examines them. The user switches it off, and what is left is done by the Pi. The phone has used the same address all the time.

## What Arciva has already

Much is there. This is why the concept is smaller than it sounds.

| Exists | Use |
| --- | --- |
| `ORIGINALS_DIR` with a mark, imports that wait and copies that are compared ([ADR-0010](../../../docs/architecture/adrs/ADR-0010-readable-originals.md), [guide](../../../docs/network-storage.md)) | The part "all photos in one place" is built. Open: a test with a real NAS, and the backup next to the originals. |
| New RAW photos appear with the picture of the camera and are developed later (`raw_development.py`) | The import is fast without a helper, and the heavy part can be done anywhere |
| `_develop` only calculates, `_store` only writes. The same in `photo_scan.py` with `look_at` and `_store` | The place to cut is there |
| The state of each photo is in the database: `assets.status`, `assets.developed`, `photo_scans.status` | After a crash, the database knows what is left |
| `_store` checks whether the photo was turned or developed in the meantime | Late results do no harm |
| Windows package with Rust module, RAW reader and ONNX Runtime | The helper for Windows is another mode of a program that exists |
| `native_module.py`: a checksum of the sources inside the module | Tells whether two computers calculate the same |
| The browser renders edits itself, and finds objects on its own graphics card (WebGPU) | Whoever sits at the workstation already uses its power for editing |

## What takes time

| Work | Where today | Cost on the Pi | To a helper? |
| --- | --- | --- | --- |
| Receive a file, checksum, metadata, previews from the picture of the camera | API, worker | 0.5 to 0.9 s of one core for the previews | No. It is as fast as the upload, and the file is on the server anyway. |
| **Develop a RAW photo** | Worker, one at a time | 3.5 to 13 s of one core | **First part** |
| **Recognise people and things** | Worker, one at a time | About 12 s of one core | **First part**, later with graphics card |
| Export | API | 0.65 s for a 24 MP JPEG with edits, more for RAW, PNG and AVIF | Second part, for many photos |
| Films | API | Not measured | Second part |
| HDR and panorama | Worker | Up to minutes | Second part |
| Zoom into the original, preview with another profile | API, kept in its memory | Not measured | Third part, only if measured as faster |
| Descriptions by Claude or Codex | Worker | Mostly waiting for the answer | No |
| Library, search, projects | API | Milliseconds | No |

### Measured for this concept

On a Raspberry Pi 5 with the published version 0.50.0 and public RAW files from [raw.pixls.us](https://raw.pixls.us). The Pi was very busy with other work, so only the time of the processor is given, and it is rather too high.

| Camera | Megapixels | Develop, and create all previews |
| --- | --- | --- |
| Sony ILCE-6400 | 24 | 3.5 s |
| Canon EOS R6 | 20 | 3.6 s |
| Canon EOS 5D Mark IV | 30 | 5.3 s |
| Canon EOS R7 | 32 | 5.8 s |
| Nikon Z 6 | 24 | 7.0 s |
| Nikon D850 | 45 | 7.3 s |
| Fujifilm X-T4 | 26 | 8.8 s |
| Fujifilm X-T5 | 40 | 13.2 s |

Seconds of one core. The average is 6.8 s.

### 2,000 RAW photos

**Calculated, not measured**, with 27 MB per photo, 100 MB/s in the network, and four things and one face in each photo:

| | Raspberry Pi alone | With a workstation |
| --- | --- | --- |
| Upload to the server | 9 minutes | 9 minutes |
| Photos can be looked at | Shortly after their upload | The same |
| Develop | 1 hour at best | 5 to 12 minutes of computing, see below for the network |
| Recognise | 3.3 hours on two cores | 8 to 20 minutes, without graphics card |
| **All done** | **More than 4 hours** | **About half an hour at best** |

The workstation is assumed to be 5 to 13 times as fast as the Pi, taken from single [public results of Geekbench 6](https://browser.geekbench.com): 1,458 and 2,232 points for a Pi 5, 10,960 for a Ryzen 7 5700X, 19,439 for a Ryzen 7 9800X3D. The real one has to be measured (task 0.4).

**The network becomes the limit.** The Pi has one gigabit port, and each original passes it several times. For 2,000 photos of 27 MB:

| Step | Disk at the Pi | NAS in the network |
| --- | --- | --- |
| Upload to the Pi | in 54 GB | in 54 GB |
| Copy to the storage | – | out 54 GB |
| Read the copy again to compare it | – | in 54 GB |
| Read it for developing | – | in 54 GB |
| Send it to the helper | out 54 GB | out 54 GB |
| Results | in 9 GB | in 9 GB |
| **Busier direction** | **63 GB, 11 minutes** | **171 GB, 29 minutes** |

Three conclusions:

- With a NAS, a faster workstation or a graphics card does not shorten an import below half an hour. If the server keeps new originals on its SSD until they are developed, 9 minutes less are needed. This belongs to the first part.
- All computers need a cable. The Pi gets 2.5 gigabit only with an adapter.
- **Recognition is the best work for a helper.** It needs only the preview of about 0.5 MB, takes the most time, and is what a graphics card is good at.

## Three ways to build it

| | A: shared folder, database and queue | **B: helpers ask the server over HTTP** | C: cluster (Kubernetes, Docker Swarm, Ray) |
| --- | --- | --- | --- |
| Idea | The same worker runs on every computer | Helpers fetch a photo, calculate, send the result | A platform distributes containers |
| Opened to the network | PostgreSQL, Redis and all folders | One address that is open already | Several services |
| Windows | Needs Docker or WSL, and mounted folders | The existing program | Linux containers in WSL |
| Rights of a helper | Everything: all photos, passwords, database | Only files of its current work | Everything |
| SQLite and desktop application | Impossible | Works, as only the server writes | Impossible |
| Files travel | Straight from the NAS | Through the server | Depends |
| To be built | Little at first, then all points of the next section | Protocol, login, leases | Little in Arciva, much to operate |

**B is recommended.** The database stays with one computer, so most problems of distributed systems do not appear. It also fits to [ADR-0011](../../../docs/architecture/adrs/ADR-0011-isolated-decoding.md), which keeps passwords away from code that reads strange files.

The price of B is that files pass through the server. If this becomes a problem, helpers with a mounted NAS can read originals there as an option. That is no part of this concept.

### What others do

Nine programs were compared in [research.md](research.md). In short:

- **Immich** and **PhotoPrism** send recognition to another computer. This is A or B with the server calling, so it needs the address of the helper, and has trouble when that one sleeps.
- **Tdarr**, **GitHub** and **GitLab** let computers fetch their work, as B does. That fits computers that come and go.
- **rffmpeg** falls back to the server itself. So does Arciva.
- Nobody recommends a database file in a shared folder.

### Why not simply start a second worker?

It would start and do some of the work. These problems were found in the code, two of them also by trying:

| Problem | Where | Effect |
| --- | --- | --- |
| After a power cut, nobody may take the photo for half an hour | arq marks a running job for `job_timeout` + 10 s, here 1,810 s | **Tried:** after killing a worker, a second one did not touch the job, and the mark had 1,784 s left. After an orderly stop, it took over in about one second. |
| Loops do not know of each other | `develop_forever`, `scan_forever`, `analyze_forever`, `store_forever` take the next photo without marking it | **Tried** with `develop_next`: two processes developed the same photo at the same time. The result stays correct, the time is wasted. Descriptions would use up the plan of the user twice. |
| Locks count in one process only | `_choosing` and `moving/` in `original_places.py`, `_lock` in `turning.py` | Two computers can move the same original at the same time |
| `IMPORTS.pause` | `worker.py` | A computer does not know that another one is importing |
| One sign of life for all workers | `WORKER_SIGN_KEY` in `jobs.py` | Nobody sees which one is missing |
| Database and queue are closed to the network on purpose | `internal` in the Compose file | They would have to be opened again |

arq is also in [maintenance only mode](https://github.com/python-arq/arq), and the [request to shorten that mark](https://github.com/python-arq/arq/issues/407) is open since 2023. This is no reason to replace it for the work on the server, but one not to build the distribution on it.

## Where the data lives

| Data | Place | Why |
| --- | --- | --- |
| Originals and `.xmp` files | NAS or disk (`ORIGINALS_DIR`) | Large, rarely read, readable without Arciva |
| **Database** | SSD of the server | Many small writes that must not get lost |
| Previews | SSD of the server | Read all the time, can be calculated again |
| Masks and repairs of edits (`media/edits`) | SSD of the server, **backup on the NAS** | Cannot be calculated again |
| Uploads, exports | SSD of the server | Temporary |
| Files on helpers | A temporary folder, deleted after the work | Nothing has to be backed up there |

> **Edits are not in the XMP files.** Arciva writes stars, labels, picks, descriptions and AI opinions there. Exposure, crop, layers, projects, albums and accounts are only in the database. Whoever has only the NAS has the photos, but not the work on them.

### The database and the NAS

| Way | Verdict |
| --- | --- |
| SQLite file in a shared folder | **No.** [SQLite](https://www.sqlite.org/wal.html) says that the WAL mode, which Arciva uses, "does not work over a network filesystem". [Locks can fail](https://www.sqlite.org/useovernet.html) there and damage the file. |
| Data folder of PostgreSQL over SMB | **No.** PostgreSQL asks for a [file system with POSIX semantics](https://www.postgresql.org/docs/current/creating-cluster.html), and its manual does not mention SMB. |
| Data folder of PostgreSQL over NFS | Possible with the option `hard`, says the same page. **Not recommended:** the database stops when the network does, and nothing is gained, as only one server may use it anyway. |
| PostgreSQL as a program **on** the NAS | Good, if the NAS can run containers, is always on and has an SSD. More devices then have to work at the same time. |
| **PostgreSQL or SQLite on the SSD of the server, backup on the NAS** | **Recommended.** Fast, independent of the network, and a broken server can be replaced. |

[PhotoPrism](https://docs.photoprism.app/getting-started/troubleshooting/mariadb) gives the same advice: run the database server on the remote computer instead of sharing its files.

SQLite stays possible for everything in this concept, also for a second server in reserve.

### The backup

This is the first thing to build. One mechanism serves the nightly backup and later the reserve.

| | |
| --- | --- |
| Database | SQLite: its [backup function](https://www.sqlite.org/backup.html), in one go. PostgreSQL: `pg_dump -Fc -Z1`. Both work during use, and both fit any processor. |
| Order | First the database, then new masks and repairs. Files that are deleted later stay in the backup as long as the oldest copy that may need them. |
| Place | `arciva-backups/` beside the folders of the accounts, readable for the user of Arciva only |
| Writing | Under a temporary name, then checked, then renamed. So a half copy never looks like a backup. |
| Check | Open the copy, count the photos, and compare with the server. For SQLite also `integrity_check`. |
| Kept | 7 days, 4 weeks, 6 months. For 20,000 photos about 3 GB with PostgreSQL. |
| Seen | The settings show the last good backup, and warn after two days without one |

**Measured** with 20,000 invented photos on the busy Pi: 6 seconds for SQLite, 11 for PostgreSQL, and nobody had to wait noticeably.

- `SECRET_KEY` is **not** in the backup, but links of galleries and second factors cannot be read without it. The user has to keep the settings in another place, and the page for the backup says so.
- The backup contains accounts and face data. It has to be encrypted if it leaves the home.
- A backup on the NAS does not help if the NAS breaks or is encrypted by an attacker. The [guide](../../../docs/self-hosting.md#backup) recommends a copy in another place.
- After a restore, the drive can be **newer** than the database: photos that were imported, moved or deleted since. A command has to compare both and offer unknown originals for import. That does not exist today.

## Architecture

```mermaid
flowchart LR
  Phone["Phone, browser"] -->|one address| Server
  subgraph Always["Always on"]
    Server["Server<br/>API, worker, web app"] --- DB[("Database<br/>and previews, SSD")]
    NAS[("NAS<br/>originals, backups")]
  end
  Server <-->|originals| NAS
  subgraph Sometimes["When needed"]
    W["Helper<br/>workstation, graphics card"]
    M["Helper<br/>mini PC"]
  end
  W -->|asks for work, sends results| Server
  M -->|asks for work, sends results| Server
```

Helpers always start the connection. So nothing has to be opened on the workstation, its address may change, and Tailscale works as well.

### One photo

```mermaid
sequenceDiagram
  participant H as Helper
  participant S as Server
  H->>S: I am here: version, kinds of work, free places
  H->>S: Give me work (waits up to 20 s)
  S-->>H: Develop photo A, token, valid for 60 s
  H->>S: Fetch the file
  loop every 20 s
    H->>S: Still working
  end
  H->>S: Previews and measured values, with the token
  S->>S: Token still valid? Photo unchanged? Then store
  S-->>H: Stored
```

### Leases

A lease says who works on what until when. It is a new table, and the only new thing that both sides have to agree on.

| `leases` | |
| --- | --- |
| `kind`, `subject_id` | What, for example `develop` and the photo. Together unique, so nothing is handed out twice. |
| `helper_id` | Who. Empty for the server itself. |
| `token` | New for each lease. A result with an old token is refused. |
| `expires_at` | 60 seconds ahead, extended every 20 seconds. Finds a computer that is gone. |
| `ends_at` | Never extended. Finds a program that hangs but still reports. To start with: 10 minutes for a photo, 2 hours for a film. |

- **What has to be done is not stored a second time.** It follows from the states that exist, such as `assets.developed = false`. A lease that is lost costs time, but never a photo.
- **One transaction** checks the token, removes the lease and stores the result. There is no moment between checking and writing.
- **The server hands out one after the other**, as only one process does it. The unique key is the safety net, not the way to decide. Tried: this avoids thousands of collisions.
- The clock of the server counts, and it sends all limits along with the work.
- The server takes its own work through leases too. So there is one way for everything, and the tests cover both.

### When work fails

A photo that cannot be read and a helper that is broken look the same at first. They must not be mixed up: in a trial, one broken helper used up all attempts of 85 out of 300 photos, which would then have gone back to the slow server.

| What happens | Counts against | Then |
| --- | --- | --- |
| A helper reports a failure | The helper | The photo does not go to this helper again |
| A photo failed on two helpers, or was lost twice with them | – | Only the server tries it, in its locked process. So a file that crashes the program cannot stop all helpers in turn. |
| It fails on the server too | **The photo** | As today: three attempts for recognition. Then it is in the list of failed photos, with "Try again". |
| A helper fails three times in a row | The helper | A pause of 1 minute, then 2, 4, up to 30. After it, one photo to try. A success ends it. |
| A helper reports that it lives, but nothing gets done | The helper | The server starts to work itself, see below |
| The storage is not connected | Nobody | The work waits |

### Who gets the work

1. A helper asks when it has a free place. Whoever is done first, asks first. So the least busy one gets the next photo, without measuring load.
2. The number of places comes from its cores and memory: one development needs up to 1 GB.
3. While helpers **finish** a kind of work, the server does not start such work itself and stays fast for the phone. Being there is not enough. The server starts again if no helper has reported for 30 seconds, if all of them have a pause, or if nothing was finished for 5 minutes although work is waiting.
4. A helper may hold one or two photos more than it has places, and fetches their files while it calculates. So the processor does not wait for the network. These go back first when it ends.
5. What somebody waits for comes before what runs in the background.

A Pi beside a workstation adds little speed, but gets slow for the person with the phone. "Let the server help along" can be a setting. Two similar computers, such as two mini PCs, share the work evenly by rule 1.

### Requests

| Request | Purpose |
| --- | --- |
| `POST /v1/helpers/pair` | A code from the settings becomes a login. The code is valid once and for ten minutes. |
| `POST /v1/helpers/claim` | Tells version, kinds and free places. Waits up to 20 s for work. |
| `GET /v1/helpers/leases/{id}/input` | The file, only while the lease is held |
| `POST /v1/helpers/leases/{id}/renew` | Still working |
| `PUT /v1/helpers/leases/{id}/files/{name}` | A result |
| `POST /v1/helpers/leases/{id}/finish` | Done, failed with a reason, or given back |
| `GET /v1/helpers`, `PATCH`, `DELETE` | For the owner: list, choose kinds, remove |

### The helper

`arciva helper --server https://…` runs the same decoding, Rust module and models as the server, but no API and no database. It is part of the desktop packages for Windows, Linux and macOS, and of the Docker image.

| Topic | Decision |
| --- | --- |
| Start on Windows | With the login of the user, as a program in the notification area. Not as a service: [services cannot show anything](https://learn.microsoft.com/en-us/windows/win32/services/interactive-services) to the user. The price: nobody works before somebody has logged in. |
| Sleep | It [asks Windows to stay awake](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-setthreadexecutionstate) only while it has work. The user can still send the computer to sleep. After waking up, old results are refused, and it asks for new work. |
| Pause | "Pause" in the notification area, "Only at certain hours" in the window, for games or video editing. A photo in work is finished, as that takes seconds. |
| Priority | Low, so that the user of the workstation notices little |
| End | It takes no new work and gives back what it has. The server does not have to wait for the lease to expire. |
| Another version | It gets no work, and says so in the notification area with a link to the right version. It does not install updates by itself at first, as that would allow a server to run programs on it. |
| Server not reachable | It asks again after 1 second, then 2, 4, up to 60, with some chance in it |

### What the owner sees

Silence was the worst problem in other programs. The settings therefore show:

- each helper: working, idle, paused and why, needs an update, last seen
- each kind of work: how many photos wait, are in work, are done today, have failed
- the time that is probably left, from the last results
- the failed photos with their reason, and "Try again"

### Same results on every computer

A helper only gets work if its module was built from the same sources (`SOURCE` in the module, `native_module.py`). For models, name and checksum of the file have to match.

One question could have ruled the concept out: does an Intel or AMD processor calculate the same as the Pi? If not, `pixel_hash`, which finds duplicates, would depend on the computer. **Tried** with the published packages for ARM64 and x64 (the latter in an emulator) and the same sensor data:

| Canon EOS 350D, Nikon D90, Fujifilm X-T4 | ARM64 and x64 |
| --- | --- |
| Pixels after demosaicing, correction of the lens, and development | The same, bit for bit |
| `pixel_hash` of the picture of the camera and of the developed photo | The same |
| JPEG files of the previews | Different bytes, no visible difference (PSNR of 58 to 62 dB, single values differ by up to 11 of 255) |

So duplicates are found regardless of who developed a photo. Previews may be compared by content, but never by checksum. A real x64 processor still has to confirm it (task 0.4).

### Graphics cards

All seven kinds of models run through ONNX Runtime, and each asks for the processor by name: `upright.py`, `recognition_models.py`, `object_tools.py`. Choosing the provider in one place is a small change.

Until recently, every graphics card needed another build of ONNX Runtime, and these builds replace each other. Now there are **additions** that are installed beside the usual one:

| Package | Graphics card | Note |
| --- | --- | --- |
| [`onnxruntime-ep-webgpu`](https://pypi.org/project/onnxruntime-ep-webgpu/) 0.6.0 | Many, on Windows, Linux and macOS | **Try first.** 7 to 18 MB. Young, so results and stability have to be checked. Linux needs Vulkan. |
| [`onnxruntime-ep-openvino`](https://pypi.org/project/onnxruntime-ep-openvino/) 1.9.0 | Intel | 53 to 77 MB, Windows and Linux on x64 |
| [`onnxruntime-gpu`](https://onnxruntime.ai/docs/execution-providers/CUDA-ExecutionProvider.html) 1.32.0 | NVIDIA | Replaces the usual one. Needs matching versions of CUDA and cuDNN, which are large. Probably the fastest for NVIDIA. |
| [Windows ML](https://learn.microsoft.com/en-us/windows/ai/new-windows-ml/supported-execution-providers) | AMD, Intel, NVIDIA, chosen by Windows | Windows 11 from version 24H2. Has a build of its own for Python. |
| [`onnxruntime-directml`](https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html) 1.24.4 | Any with DirectX 12 | Replaces the usual one. Only maintained, and older than the 1.32.0 of Arciva. No longer the first choice. |

In Docker on Windows, only [NVIDIA cards](https://docs.docker.com/desktop/features/gpu/) are documented, through WSL 2.

**Recommendation:** first the processor of the workstation, which already shortens recognition from hours to minutes. Then the WebGPU addition, with the processor as the way back if it does not start or gives other results. Vectors from a graphics card differ slightly, so the limits for "the same person" have to be checked with them.

Developing RAW photos on a graphics card would mean writing LibRaw's and our own steps again as shaders. With a gigabit network, it would hardly make an import faster.

### Security

- A login of a helper only works below `/v1/helpers`. The database has only its checksum, and the owner can remove it at any time.
- A helper sees photos of **all** accounts while it works on them. So only the owner may connect one, and the settings say so.
- Faces are biometric data ([ADR-0009](../../../docs/architecture/adrs/ADR-0009-recognition.md)). Previews and vectors now travel to another computer. They are sent over HTTPS or Tailscale, and the helper stores none of them.
- The server does not trust results: number, size and format of files are checked, and values have limits.
- RAW, HEIC and videos are read in locked processes on the helper too.
- `middleware.py` refuses large requests without the login of a user. The new requests need their own rule there.

## What happens when something fails

| What is off | Effect |
| --- | --- |
| Helper, orderly | Its work goes back at once |
| Helper, power cut | Its photos wait up to 60 seconds, then somebody else starts them again |
| All helpers | The server does everything itself |
| Helper, asleep | Like a power cut. After waking up, it goes on with new photos. |
| Program of a helper hangs | Ends after the limit for the whole work |
| Helper is broken | It gets a pause, others go on, no photo is given up |
| Network of a helper | Like a power cut. A late result is refused, or stored if nobody else has started. |
| NAS | Browsing and editing go on. Imports, development, full size and exports wait. This is built already. Recognition goes on, as it uses previews. |
| **Server** | **Nothing works**, even if the workstation is on. See the next section. |

The NAS and the server are single points. More helpers bring speed, not safety.

## If the server fails

| Step | How | Lost at worst | Needs |
| --- | --- | --- | --- |
| **1. Replace** | Restore the nightly backup on any computer, connect the NAS | The work of one day. Previews are calculated again or come from a backup. | Task 0.2 |
| **2. Reserve** | A second computer gets the same backup every 15 minutes, and new previews and masks. One command makes it the server. | 15 minutes | Two computers that are always on |
| **3. Automatic** | A cluster decides by itself | Nothing or seconds | Three computers that are always on, much more to operate |

**Recommended: step 1 now, step 2 with the mini PC, not step 3.**

**Why not a constant copy?** PostgreSQL can do that, but its [manual](https://www.postgresql.org/docs/16/warm-standby.html) says that "the hardware architecture must be the same". A mini PC with x64 and a Pi with ARM cannot do it. Logical replication could, but [does not copy changes of tables](https://www.postgresql.org/docs/16/logical-replication-restrictions.html), which come with updates of Arciva. A copy every 15 minutes takes the Pi about 11 seconds, works with SQLite too, and is the backup that has to be built anyway.

**Why not automatic?** Two computers cannot tell whether the other one is off or only the cable between them. Both would become the server, and both would accept edits. PostgreSQL [does not detect failures itself](https://www.postgresql.org/docs/current/warm-standby-failover.html) and warns of exactly this case. A third voice solves it. The workstation cannot be this voice, as it is usually off. For a home, a command is the better trade.

### Take over safely

`arciva take-over` on the reserve:

1. Shows how old its copy is, and asks whether the old server is really gone.
2. Restores the last copy and checks it. If that fails, nothing has changed for the old server.
3. Writes a **new identity** into the mark on the drive (`.arciva-originals`) and into its own note, and starts. The old server compares both, no longer finds its own, and cannot write originals any more. **Tried** with the existing code: it works. `--adopt` of today keeps the identity, so both servers stay connected.
4. Compares the drive with the database, and offers originals that came later.
5. Tells how to move the name to this computer.

The old server must also notice this when it is switched on again: it shows that another server has taken over, and accepts no edits. This is new. Until then, it would still take edits that nobody ever sees again. If the drive is a disk at the broken Pi, it has to be connected to the new server first.

The address stays the same if it is a name (DNS or Tailscale) and not a number. The app for phones keeps its data for one address, so this matters.

### Two servers at the same time

**Decided: the API does not run several times.** Sharing visitors between several APIs is something else than sharing work, and nobody needs it here: a Pi answers requests in milliseconds once the heavy work is gone. If it is wanted one day, this has to leave the memory of the process first:

- exports and films (`BackgroundTasks`), running answers of the assistant (`_running` in `agent.py`)
- who writes an upload (`_writers`), attempts for logins (`attempts.py`)
- locks for turning, names and moving
- developed photos for zoom and profiles (`FullPhotos`, `Developer`), or every visitor always gets the same server

The second part of this change already moves the exports.

## Wake the workstation

Possible as a convenience, with a packet of 102 bytes and no new dependency. Limits:

- Windows supports it [only from sleep and from hibernation that the user chose](https://learn.microsoft.com/en-us/troubleshoot/windows-client/setup-upgrade-and-drivers/wake-on-lan-feature), not after shutting down. Some mainboards can do more.
- It needs a cable, and settings in the BIOS and the network card.
- The server must be in the same network.

So the workstation should sleep instead of being shut down. It stays the decision of the user when it is woken: by a button, or for more than a chosen number of waiting photos.

## Dependencies

| | Server | Helper | Needed for |
| --- | --- | --- | --- |
| New Python packages | None (`httpx` is there already) | None | Parts 1 and 3 |
| `pg_dump` in the image, same main version as the server | Yes, only with PostgreSQL | – | Part 0 |
| Graphics card | – | `onnxruntime-ep-webgpu`, beside the usual ONNX Runtime | Part 2, optional |
| Driver of the graphics card | – | Yes | Part 2, optional |
| PostgreSQL | Optional as today | – | – |
| HTTPS or Tailscale | Recommended | – | From part 1 |
| Cable, at least one gigabit | Yes | Yes | From part 1 |
| Redis | As today, only inside the server | – | – |

Not needed: Kubernetes, a load balancer, object storage, Celery, a shared folder on Windows.

## Possible and not possible

| Possible | Condition |
| --- | --- |
| Workstation takes the heavy work as soon as it is on | Part 1 |
| Switch it off at any time | Part 1. A photo in work starts again. |
| Three or more computers, least busy first | Part 1, comfortable with part 3 |
| Windows, Linux, macOS, ARM and x64 mixed | Same version of Arciva |
| Mini PC becomes the server, Pi the reserve | Possible today by hand ([guide](../../../docs/network-storage.md#move-to-a-new-server)), comfortable with part 4 |
| Helper away from home | Works through Tailscale, but originals are too large for most connections |

| Not possible, or not sensible | Why |
| --- | --- |
| Use Arciva with the workstation while the server is off | There is only one database. Part 4 is the answer. |
| Two servers with one library | Both would change the same files and rows |
| Automatic takeover with two computers | See above |
| Database file in a shared folder | See above |
| One photo on several computers | Sending parts takes longer than calculating them |
| Faster descriptions by AI | The limit is the plan of the user and the answer time |
| Faster library or search | They do not use this kind of work |
| Helpers with another version | Results could differ without anybody noticing |

## Order of work

| Part | Result for the user | Size | Risk |
| --- | --- | --- | --- |
| 0. Prepare | Edits survive a broken server | Small | Low |
| **1. Helper for RAW and recognition** | An import is done in minutes instead of hours | Large: leases, login, helper, settings | Medium: Windows, power cuts |
| 2. Exports, films, graphics card | Large exports and films are faster, and survive a restart | Medium | Medium: packages |
| 3. Several helpers | More comfort, wake up | Small | Low |
| 4. Reserve | Back within minutes | Medium, as the backup of part 0 does most of it | Medium: has to be exercised |

After part 1, measure again before starting part 2. If the network is the limit, the graphics card can wait.

### When is part 1 good?

Measured with 2,000 RAW photos on the real computers:

| Goal | Limit |
| --- | --- |
| All photos developed and recognised, disk at the Pi, cable, workstation on | 45 minutes |
| Library and normal view on the phone meanwhile | Not slower than without an import |
| Workstation switched off at the plug in the middle | Nothing lost, nothing double, the next computer goes on within 2 minutes |
| Workstation asleep for an hour | The same, and less than 10 lines of log about it |
| A helper that always fails | No photo is given up |
| Without any helper | Not more than 5 % slower than today |

These limits are proposals, derived from calculated times. Task 0.4 may change them.

## A part on the internet

Asked after this change was built: can a server at home be combined with a hosted one, for example on Fly.io? With what exists, only with **one** server:

| | Server at home, proxy on the internet | Server hosted, helpers at home |
| --- | --- | --- |
| Originals | At home | With the provider |
| Import of 2,000 RAW photos of 27 MB | In the home network | 54 GB up, about 3 hours with 40 Mbit/s, and down again to the helpers |
| Works while the home is offline | No | Yes |
| Space on [Fly.io](https://docs.fly.io/about/pricing), December 2026 | None | $0.15 per GB and month, so $75 for 500 GB, which is the [largest volume](https://docs.fly.io/volumes/overview) |
| Safety | As today | A volume is on one machine and is not copied by the provider |

Neither was tried. For own devices, Tailscale is enough.

### Not built: a hosted copy for looking

The originals would stay at home, and a small hosted instance would show previews while the server is off. The server stays the only one that decides:

1. It sends previews and the data of what is shared. The connection starts at home.
2. The hosted instance shows them. It has no originals, so no full size, no export and no developing.
3. Changes made there wait until the server is back, like those of a device [without a connection](../../../docs/backend/api.md#changes-made-without-a-connection).

| Step | Content | Difficulty |
| --- | --- | --- |
| 1 | Only shared galleries, with the selection of visitors | Small. Only photos that were shared leave the home |
| 2 | The whole library for looking | Accounts, search, and deleting on both sides |
| 3 | Changes and uploads as well | Two sides can change the same photo |

20,000 previews of JPEG photos need about 10 GB. The large preview of a RAW photo is about ten times as big, so only smaller sizes would be sent. This would be a change of its own, beginning with step 1.

The other way round, with the server in the cloud and the originals at home, is described in [cloud-app-home-storage](../cloud-app-home-storage/proposal.md).

## Decisions

These were made with the building of this change. The first three depend on the devices of the user, and nothing in Arciva has to change for another answer.

| Question | Answer |
| --- | --- |
| Is the storage a NAS of its own, or a disk at the Pi? | Both are supported. A NAS survives a broken Pi, but its traffic shares the port of the Pi with the helpers. |
| Which graphics card has the workstation? | Any with Direct3D 12 or Vulkan can be tried with WebGPU. CUDA is left out until 2.4 shows that it is worth its size. |
| Which computer becomes the server when the mini PC comes? | The mini PC, as it is faster for zoom and exports. The Pi becomes the reserve. |
| How much work may be lost if the server breaks? | One day, or one hour with `BACKUP_INTERVAL_HOURS=1`. New photos are found again on the drive. |
| Does the helper start with Windows? | Yes, with a switch to turn it off |
| Should the server help along while a helper is there? | No, so that the phone stays fast |

## What was not checked

- No real workstation, no graphics card and no NAS were available. All times for them are calculated.
- The x64 comparison ran in an emulator, with three RAW files, and previews of two of them compared pixel by pixel. Exports and models were not compared.
- The Pi was busy during all measurements.
- That two workers use the same photo was tried for developing. For the other loops, it was only read in the code.
- The rules for leases were tried with a small model, not in Arciva: with invented work, short times and all programs on one computer.
- The backup was tried with invented data. `pg_dump` ran between two ARM computers only. That it fits x64 is what the manual says.
- The additions for graphics cards were not tried with a model. On the Pi, WebGPU loads but finds no card. So a helper tries its card first and compares it with the processor, and the switch is off at first. Version 0.5.0 is used, as 0.6.0 brings a preview of Direct3D 12 for Windows that needs the developer mode.
- The programs of others were judged by their documentation and reports of users, Flamenco only by excerpts in search results.
