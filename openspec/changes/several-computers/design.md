State of the research: 25 December 2026, for version 0.50.0. Nothing of it is built yet.

## In short

| Question | Answer |
| --- | --- |
| Can the workstation do the heavy work, and the Pi do it when the workstation is off? | Yes. It needs no action when switching the workstation on or off. |
| Can several computers share the work? | Yes, photo by photo. Each one fetches the next photo when it has a free place, so the least busy one gets it. |
| Do all computers need access to the NAS? | No. Only the server does. Helpers get each file from the server. |
| Does the database belong on the NAS? | Not in a shared folder. It stays on the SSD of the computer that is always on, with a backup on the NAS every night. |
| Can a second Pi take over if the first one fails? | Yes, by hand. Safe automatic takeover needs three computers that are always on. |
| Does the graphics card help? | For recognising people and things, yes. Not for developing RAW photos, as that code runs on the processor. |
| New dependencies | None on the server. Helpers with a graphics card need another build of ONNX Runtime. |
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

| Program | Way | What we learn |
| --- | --- | --- |
| [Immich, machine learning](https://docs.immich.app/guides/remote-machine-learning) | B, but the server calls the helper. Sends previews. | Addresses are tried in order, so the local one is the way back. No balancing. The helper has "no security measures whatsoever". |
| [Immich, workers](https://docs.immich.app/guides/scaling-immich) | A | Every worker needs the database and Redis, and usually mounted folders |
| [Tdarr](https://docs.tdarr.io/docs/nodes/nodes) | Both. Nodes collect work from the server. "Mapped" ones share folders, "unmapped" ones get files. | Different paths on Windows and Linux need translation. Nodes that only calculate do not. |
| [PhotoPrism](https://docs.photoprism.app/getting-started/advanced/docker-volumes) | Shared folders for originals | Database files never in a shared network folder |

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

SQLite stays possible for one server with helpers. A second server in reserve needs PostgreSQL.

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
| `expires_at` | 60 seconds ahead. The clock of the server counts. |

- What has to be done is **not** stored a second time. It follows from the states that exist, such as `assets.developed = false`. A lease that is lost costs time, but never a photo.
- Only the server writes leases, by inserting a row with a unique key. That works the same in PostgreSQL and SQLite. `FOR UPDATE SKIP LOCKED` is only needed if the API runs several times one day.
- The server takes its own work through leases too. So there is one way for everything, and the tests cover both.
- Work of helpers that fails counts as an attempt. After three, the server tries it itself, and only that result counts as an error.

### Who gets the work

1. A helper asks when it has a free place. Whoever is done first, asks first. So the least busy one gets the next photo, without measuring load.
2. The number of places comes from its cores and memory: one development needs up to 1 GB.
3. While a helper is there that can do a kind of work, the server does not start such work itself and stays fast for the phone. It starts again 30 seconds after the last sign of life, or if work waits although helpers are there.
4. What somebody waits for comes before what runs in the background.

A Pi beside a workstation adds little speed, but gets slow for the person with the phone. "Let the server help along" can be a setting. Two similar computers, such as two mini PCs, share the work evenly by rule 1.

### Requests

| Request | Purpose |
| --- | --- |
| `POST /v1/helpers/pair` | A code from the settings becomes a login. The code is valid once and for ten minutes. |
| `POST /v1/helpers/claim` | Tells version, kinds and free places. Waits up to 20 s for work. |
| `GET /v1/helpers/leases/{id}/input` | The file, only while the lease is held |
| `POST /v1/helpers/leases/{id}/renew` | Still working |
| `PUT /v1/helpers/leases/{id}/files/{name}` | A result |
| `POST /v1/helpers/leases/{id}/finish` | Done, failed, or given back |
| `GET /v1/helpers`, `PATCH`, `DELETE` | For the owner: list, choose kinds, remove |

### The helper

`arciva helper --server https://…` runs the same decoding, Rust module and models as the server, but no API and no database. It is part of the desktop packages for Windows, Linux and macOS, and of the Docker image. On Windows it should start with the login and show in the notification area whether it works.

It keeps Windows awake only while it has work. When it ends, it gives its work back.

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

All seven kinds of models run through ONNX Runtime, and each asks for the processor by name: `upright.py`, `recognition_models.py`, `object_tools.py`. Choosing the provider in one place is a small change. The packages are the difficulty: they replace each other, so a helper needs a build of its own.

| Graphics card | Package | Note |
| --- | --- | --- |
| Any with DirectX 12, on Windows | [`onnxruntime-directml`](https://pypi.org/project/onnxruntime-directml/) | Easiest to install. In ["sustained engineering"](https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html): still supported, new work goes to Windows ML. Latest version 1.24.4 of March 2026, while Arciva uses 1.32.0. Only one photo at a time per model, as Arciva does already. |
| NVIDIA, Windows and Linux | `onnxruntime-gpu` | Needs matching versions of [CUDA and cuDNN](https://onnxruntime.ai/docs/execution-providers/CUDA-ExecutionProvider.html), which are large |
| NVIDIA in Docker on Windows | The same | [Docker Desktop](https://docs.docker.com/desktop/features/gpu/) documents only NVIDIA cards, through WSL 2 |

**Recommendation:** first the processor of the workstation, which already shortens recognition from hours to minutes. Then DirectML, if measuring shows that it is worth a second Windows package. Vectors from a graphics card differ slightly, so the limits for "the same person" have to be checked with them.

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
| Network of a helper | Like a power cut. A late result is refused, or stored if nobody else has started. |
| NAS | Browsing and editing go on. Imports, development, full size and exports wait. This is built already. Recognition goes on, as it uses previews. |
| **Server** | **Nothing works**, even if the workstation is on. See the next section. |

The NAS and the server are single points. More helpers bring speed, not safety.

## If the server fails

| Step | How | Lost at worst | Needs |
| --- | --- | --- | --- |
| **1. Replace** | Restore the nightly backup on any computer, connect the NAS | The work of one day. Previews are calculated again or come from a backup. | Task 0.2 |
| **2. Reserve** | A second computer has a constant copy of the database and previews. A command makes it the server. | Seconds, as the copy is asynchronous | PostgreSQL, two computers that are always on |
| **3. Automatic** | A cluster decides by itself | Nothing or seconds | Three computers that are always on, much more to operate |

**Recommended: step 1 now, step 2 with the mini PC, not step 3.**

Two computers cannot tell whether the other one is off or only the cable between them. Both would become the server, and both would accept edits. PostgreSQL [does not detect failures itself](https://www.postgresql.org/docs/current/warm-standby-failover.html) and warns of exactly this case. A third voice solves it. The workstation cannot be this voice, as it is usually off. For a home, a command that takes a minute is the better trade.

The address stays the same if it is a name (DNS or Tailscale) and not a number. The app for phones keeps its data for one address, so this matters.

### Two servers at the same time

Sharing visitors between several APIs is something else than sharing work, and nobody needs it here: a Pi answers requests in milliseconds once the heavy work is gone. If it is wanted one day, this has to leave the memory of the process first:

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
| ONNX Runtime with graphics card | – | `onnxruntime-directml` or `onnxruntime-gpu`, instead of the usual one | Part 2, optional |
| Driver of the graphics card | – | Yes | Part 2, optional |
| PostgreSQL | Optional as today | – | Required for part 4 |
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
| 4. Reserve | Back within minutes | Medium | High: has to be exercised |

After part 1, measure again before starting part 2. If the network is the limit, the graphics card can wait.

## Open decisions

| Question | Recommendation |
| --- | --- |
| Is the storage a NAS of its own, or a disk at the Pi? | Both work. A NAS survives a broken Pi, but its traffic shares the port of the Pi with the helpers. |
| Which graphics card has the workstation? | Decides between DirectML and CUDA. Not needed for part 1. |
| Which computer becomes the server when the mini PC comes? | The mini PC, as it is faster for zoom and exports. The Pi becomes the reserve. |
| How much work may be lost if the server breaks? | One day at first. Seconds with part 4. |
| Does the helper start with Windows? | Yes, with a switch to turn it off |
| Should the server help along while a helper is there? | No, so that the phone stays fast |

## What was not checked

- No real workstation, no graphics card and no NAS were available. All times for them are calculated.
- The x64 comparison ran in an emulator, with three RAW files, and previews of two of them compared pixel by pixel. Exports and models were not compared.
- The Pi was busy during all measurements.
- That two workers use the same photo was tried for developing. For the other loops, it was only read in the code.
- The tools of others were judged by their documentation.
