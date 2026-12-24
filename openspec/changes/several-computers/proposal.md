## Why

Arciva runs on one computer. A Raspberry Pi is always on and saves power, but after a photo shoot with 2,000 RAW photos it has work for hours. A workstation could do it in a fraction of the time, but does not run all day. Until now, people have to choose one of them.

## What Changes

One computer stays **the server**: it is always on and has the database, the previews and the address that phones open. Any number of other computers can be **helpers**: they fetch work from the server, calculate, and send the result back. If no helper is there, the server does everything itself, as today.

**First part: a helper for the work after an import**
- Develop RAW photos, and recognise people and things, on a helper.
- Helpers are connected once with a code. The settings show which ones are there and what they do.
- A photo whose helper disappears is given to another computer about a minute later.

**Second part: exports, films and graphics cards**
- Exports, films and merged photos can run on a helper.
- Recognition can use the graphics card of a helper.

**Third part: several helpers**
- Each one takes new work when it has a free place, so the least busy one gets it.
- The owner decides what each helper may do. The server can wake a sleeping helper.

**Fourth part: a second server in reserve**
- A copy of the database and the previews on another computer that is always on, which takes over by hand.

## Impact

- New capability: compute-helpers
- New tables: `helpers`, `leases`. The states of photos and exports stay as they are
- New requests below `/v1/helpers`, with their own login that only gives access to work that was handed out
- New mode of the desktop application: `arciva helper`
- No new dependency for the server. Helpers with a graphics card need another build of ONNX Runtime
- Affected code: worker loops, RAW development, recognition, exports, settings page, desktop packages

## Limits

- The server has to run. If only the workstation is on, Arciva cannot be used, until the fourth part exists.
- One photo is never split between computers.
- Graphics cards do not make developing RAW photos faster, because that code runs on the processor.
- Descriptions by Claude or Codex do not get faster. They wait for an answer from the internet.
- The storage with the originals has to be reachable for the server. Helpers never access it themselves.

Research, measurements, alternatives and architecture are in [design.md](design.md).
