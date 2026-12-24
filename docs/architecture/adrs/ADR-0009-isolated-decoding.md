# ADR-0009 — Decode Photos in Isolated Processes

**Status**: Accepted (2026-12-24).

**Context**: LibRaw, libheif and FFmpeg are written in C and C++ and read files that anybody can prepare. New errors in them are found regularly. They ran inside the API and the worker, which know the password of the database and can read the photos of all accounts. One prepared photo could have been enough to reach everything.

**Decision**: These libraries run in child processes (`backend/app/decoding/`). A child gets one open file and returns pixels. It starts without secrets in its environment and with limits on memory and time. On Linux, seccomp forbids it to open files and connections or to start programs. macOS uses `sandbox_init`, Windows a token that matches no user and no group, with a job object. The first thread borrows the rights of the user to load the libraries, and gives them back before the first photo, as browsers do it for their pages. JPEG, PNG and WebP are still decoded in Rust within the application, with a limit on the pixels.

**Alternatives**: A container for each photo (too slow, and not available in the desktop application). WebAssembly builds of the libraries (much slower on a Raspberry Pi, and none is maintained for RAW). Only updating quickly (does not help before an error is known).

**Consequences**: Developing takes about as long as before, because the pixels are passed on without encoding. Each running child needs about 100 MB, so there are at most two of each kind, and they end after a minute without work. A child reads up to 200 photos: one that was taken over could change the results of the next ones, but cannot send them anywhere.
