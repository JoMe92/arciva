## Why

Arciva runs on one computer. A Raspberry Pi is always on and saves power, but after a photo shoot with 2,000 RAW photos it has work for hours. A workstation could do it in a fraction of the time, but does not run all day. Until now, people have to choose one of them.

## What Changes

One computer stays **the server**: it is always on and has the database, the previews and the address that phones open. Any number of other computers can be **helpers**: they fetch work from the server, calculate, and send the result back. If no helper is there, the server does everything itself, as today.

**Before that: a backup every night**
- Database and masks go to the storage with the originals, during use. The settings show the last good one.

**First part: a helper for the work after an import**
- Develop RAW photos, and recognise people and things, on a helper.
- Helpers are connected once with a code. The settings show which ones are there and what they do.
- A photo whose helper disappears is given to another computer about a minute later.
- A helper that keeps failing gets a pause. The settings show what waits, what failed and why.

**Second part: exports, films and graphics cards**
- Exports, films and merged photos can run on a helper.
- Recognition can use the graphics card of a helper, with an addition to ONNX Runtime.

**Third part: several helpers**
- Each one takes new work when it has a free place, so the least busy one gets it.
- The owner decides what each helper may do. The server can wake a sleeping helper.

**Fourth part: a second server in reserve**
- The backup is on the drive with the originals, every night or every hour. One command makes any computer that reaches the drive the server, and the old one then accepts no changes.

## Impact

- New capabilities, both built: `compute-helpers` and `server-reserve`, see `openspec/specs`
- New tables, among them `helpers`, `leases`, `renderings` and `makings`. The states of photos and exports stay as they are
- New requests below `/v1/helpers`, with their own login that only gives access to work that was handed out
- New mode of the desktop application: `arciva helper`
- The backup is always an SQLite file, so `pg_dump` is not needed. Helpers with a graphics card need an addition to ONNX Runtime
- Affected code: worker loops, RAW development, recognition, exports, settings page, desktop packages

## State

All parts are built. What needs real devices is open in [tasks.md](tasks.md): a NAS, the workstation, its graphics card, and an import of 2,000 RAW photos. How it is used is in the [user guide](../../../docs/user-guide/devices.md), and in detail in [Several computers](../../../docs/helpers.md) and [Backup](../../../docs/backup.md).

## Limits

- The server has to run. If only the workstation is on, Arciva cannot be used, unless the workstation takes over for good.
- One photo is never split between computers.
- Graphics cards do not make developing RAW photos faster, because that code runs on the processor.
- Descriptions by Claude or Codex do not get faster. They wait for an answer from the internet.
- The storage with the originals has to be reachable for the server. Helpers never access it themselves.

Architecture, measurements and alternatives are in [design.md](design.md). How other programs do it, and what was tried, is in [research.md](research.md).
