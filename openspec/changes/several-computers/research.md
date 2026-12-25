How other programs share work between computers, what goes wrong there, and what was tried for Arciva. State: 25 December 2026. The result is in [design.md](design.md).

## In short

- **No program that was looked at does all of this for photos at home.** Photo servers can send recognition to another computer, but the good rules for computers that come and go are found in render farms and build servers.
- **Fetching work is the usual way** when computers come and go. Nobody has to know their address, and a busy one simply does not ask.
- **The worst reported failures are silent ones.** A helper goes to sleep, and thousands of photos count as done without being done.
- Six things in the first version of this concept were wrong or too weak. They are listed [below](#what-changed-in-this-concept).

## Programs

| Program | Who starts | Which computer | One is missing | Files | Login |
| --- | --- | --- | --- | --- | --- |
| [Immich](https://docs.immich.app/guides/remote-machine-learning), recognition | The server sends | Addresses in order, "no attempt to distribute load" | The next address, if there is one. Otherwise the work fails, and somebody has to press "Missing". | Previews are sent | "No security measures whatsoever" |
| [PhotoPrism](https://docs.photoprism.app/developer-guide/vision/service/), recognition | The server sends | One address for each model | Not described | – | None for the service |
| [PhotoPrism Portal](https://www.photoprism.app/pro/kb/portal/) | Computers register | Roles: `instance`, `service`, `portal` | Not described | – | A token to join, then a login of its own. Needs an Enterprise license. |
| [Tdarr](https://docs.tdarr.io/docs/nodes/nodes), films | Computers fetch | Any with a free place. [Separate numbers](https://docs.tdarr.io/docs/nodes/workers) for processor and graphics card. | Not described | Shared folders, or sent ("unmapped", mostly paid) | [A key for each computer](https://docs.tdarr.io/docs/other/authentication), on by default since version 3 |
| [rffmpeg](https://github.com/joshuaboniface/rffmpeg) for Jellyfin | The server sends, over SSH | An idle one at once, else the one with the fewest programs, with weights | Asked for one second, then skipped. At last the server itself. | Shared folders with the same paths | SSH key |
| [Frigate](https://docs.frigate.video/configuration/object_detectors), objects in videos | The server sends | Detectors share one queue | Not described | The manual warns that a network makes it slower | Not described |
| [Nextcloud](https://docs.nextcloud.com/server/latest/admin_manual/exapps_management/AppAPIAndExternalApps.html), AI | A tunnel started by the other computer | – | Tasks stay "scheduled" | – | Shared key |
| [GitHub](https://docs.github.com/en/actions/reference/runners/self-hosted-runners), build servers | Computers ask, only outgoing connections | Any that fits | Not picked up within 60 seconds: back into the queue. No computer for 24 hours: failed. | – | Own login. Without updates, no more work. |
| [GitLab Runner](https://docs.gitlab.com/runner/configuration/advanced-configuration/) | Computers ask, every 3 seconds by default | Any that fits, limits for each | – | – | A token of its own, not the one used to register |
| Flamenco, render farm of Blender | Computers ask | By kind of work and tags | Limits for the computer and for the task, a list of blocked computers, sleep times | One shared folder | – |

The website of Flamenco refuses automatic access. Its line comes from excerpts in search results, not from reading the manual.

**Photo editors** do not help. In the [forum of Adobe](https://community.adobe.com/t5/idea-lightroom-classic/p:-allow-catalog-to-be-stored-on-a-networked-drive./idi-p/12249981), users of Lightroom Classic ask for a catalog on a network drive, and it is still not allowed. DaVinci Resolve has a [database server](https://workflow.frame.io/guide/collaborative-editing-resolve) for several workstations, and all of them need the media at the same path. Both confirm: share a database program, never a database file.

## What went wrong for others

| Report | What happened | Rule for Arciva |
| --- | --- | --- |
| [Immich 15134](https://github.com/immich-app/immich/issues/15134) | A workstation with a graphics card fell asleep. The server tried on without a break: 4,500 errors and 70,000 lines of log in half an hour. | A sleeping helper does not ask, so nothing is sent to it. A failing one gets a pause that grows. |
| [Immich 32815](https://github.com/immich-app/immich/issues/32815), closed in November 2026 | The recognition was restarted. About 370 tasks "completed" within two seconds, with 0 failed. In another night, 444 photos were left out. | What is open follows from the photo itself, not from a queue. The settings count what is waiting and what failed. |
| The same report | The server gave up after 300 seconds, while the other side was allowed 900 | The server alone sets the limits, and sends them along with the work |
| [Immich, manual](https://docs.immich.app/guides/remote-machine-learning) | Different versions "may cause bugs and instability" | Another version gets no work, and the settings say so |
| [BOINC](https://github.com/BOINC/boinc/wiki/Homogeneous-redundancy) | Different processors give different numbers. BOINC therefore groups computers that calculate the same. | The same, but proven by a test: see "Same results" in [design.md](design.md) |

## Rules from large systems

| Rule | Source | In Arciva |
| --- | --- | --- |
| A computer asks only when it has room, so it cannot be overloaded, and it needs no open port | [Temporal](https://docs.temporal.io/task-queue) | Yes |
| A sign of life, **and** a limit for the whole work. The first finds a dead computer, the second a program that hangs. | [Temporal](https://docs.temporal.io/encyclopedia/detecting-activity-failures) | New |
| Extending does not go on forever: 12 hours at most | [Amazon SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html) | New, shorter |
| Work can be handed out twice in rare cases, so storing must allow it | The same | Yes |
| What fails several times goes to a separate place, so that somebody sees it | The same | New: the list of failed photos |
| Checking the time before writing is not enough. The storage itself has to refuse an old token. | [Kleppmann](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html) | Token and result in one transaction. New: also for the drive with the originals. |

Kleppmann uses numbers that grow, as his storage does not know the lock. In Arciva, lease and photo are in the same database, so comparing for equality is enough.

## Backup and takeover

| Fact | Source | Consequence |
| --- | --- | --- |
| The constant copy of PostgreSQL needs the **same hardware architecture** and the same main version | [Manual, 27.2](https://www.postgresql.org/docs/16/warm-standby.html) | Impossible between a mini PC (x64) and a Raspberry Pi (ARM) |
| Logical replication works between platforms, but does not copy changes of tables | [Manual, 31](https://www.postgresql.org/docs/16/logical-replication.html), [31.6](https://www.postgresql.org/docs/16/logical-replication-restrictions.html) | Arciva changes tables when it is updated, so every update would need care |
| `pg_dump` works during use, blocks nobody, and its archives fit other architectures | [Manual](https://www.postgresql.org/docs/16/app-pgdump.html) | Right for both nightly backup and reserve |
| SQLite can copy a database in use. A write during a copy in steps "usually restarts the backup process". | [Backup API](https://www.sqlite.org/backup.html) | Copy in one go, see the trial |
| [Litestream](https://litestream.io/how-it-works/) copies SQLite all the time | Its manual | Loses less, but is another program to operate, and only for SQLite |
| Immich makes a dump every night and keeps 14 | [Manual](https://docs.immich.app/administration/backup-and-restore) | A program that people use at home does the same |

## Tried for Arciva

Throwaway programs on the busy Raspberry Pi 5 (load of 27 to 46), so real times are shorter. All data was invented. The programs are not in the repository.

### Rules for leases

A small server and helpers that talk over HTTP, with SQLite and with PostgreSQL 16. The times were 20 times shorter than planned: 3 seconds for a lease.

| Trial | Result |
| --- | --- |
| Two programs killed, two frozen for longer than their lease and woken again, 120 photos | All stored exactly once, nothing lost, both late results refused |
| A program that hangs but still reports that it lives | The limit for the whole work ends it. Without this limit, its photo would never be done. |
| **Broken helper that fails at once, three attempts for each photo** (the first version of this concept) | **85 of 300 photos used up their attempts**, although a healthy helper was there. They would all have gone back to the slow server. |
| Broken helper, pause after three failures in a row | All 300 done, 14 failed attempts instead of 409 |
| 12 places ask at the same time, and a unique key decides | Correct, but wasteful: with PostgreSQL about 2,300 collisions for 400 photos, 83 and 89 seconds |
| The same, but the server hands out one after the other | No collision, 44 and 49 seconds. With SQLite 29 and 32 instead of 35 and 37. |

Ten photos per second are more than the network can carry.

### Copy of a database in use

Arciva's own tables with 20,000 invented photos, 100,000 things and their vectors: 333 MB with SQLite, 237 MB with PostgreSQL. Something was written ten times per second meanwhile.

| Way | Time | Longest wait of a write | Result |
| --- | --- | --- | --- |
| SQLite, backup in one go | 6.3 s | 3 ms | Complete, 334 MB |
| SQLite, `VACUUM INTO` | 8.2 s | 1 ms | Complete, 328 MB |
| SQLite, backup in small steps | **Not done after 60 s**, as every write starts it again | 72 ms | – |
| PostgreSQL, `pg_dump -Fc -Z1` | 11.3 s | Not measured | 163 MB, restored in 15 s |
| PostgreSQL, `pg_dump -Fc -Z6` | 26.3 s | Not measured | 152 MB |

### Lock out the old server

`backend/app/originals.py` compares a mark on the drive with a note of the server. Tried with this file and two servers:

| Mark | Old server | New server |
| --- | --- | --- |
| `move_originals --adopt`, as today | Connected | Connected. Both can write. |
| **New identity for the new server** | **Not connected, writing is refused** | Connected |

### Graphics card as an addition

`onnxruntime-ep-webgpu` 0.6.0 was installed beside `onnxruntime` 1.32.0 on the Pi. It loads, but found no graphics card it can use. So only the installation is proven, not that Arciva's models run with it.

## What changed in this concept

| First version | Now | Reason |
| --- | --- | --- |
| Reserve with replication of PostgreSQL | A copy every 15 minutes, for SQLite too | Replication does not work between a mini PC and a Pi |
| Three failures of helpers count against the photo | They count against the helper, which gets a pause | In the trial, 85 of 300 photos went back to the server for no good reason |
| A unique key alone decides who gets a photo | The server hands out one after the other. The key stays as a safety net. | Collisions |
| Only a sign of life | Also a limit for the whole work | A program that hangs |
| Own package for graphics cards | An addition to the usual ONNX Runtime comes first | New packages of November and December 2026 |
| "Make sure the old server is off" | A new identity on the drive locks it out | Tried, needs little code |
