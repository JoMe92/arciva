# ADR-0011 — Decode Photos in Isolated Processes

**Status**: Accepted (2026-12-24).

**Context**: LibRaw, libheif and FFmpeg are written in C and C++ and read files that anybody can prepare. New errors in them are found regularly. They ran inside the API and the worker, which know the password of the database and can read the photos of all accounts. One prepared photo could have been enough to reach everything.

**Decision**: These libraries run in child processes (`backend/app/decoding/`). A child gets one open file and returns pixels. It starts without secrets in its environment and with limits on memory and time. On Linux, seccomp forbids it to open files and connections or to start programs. macOS uses `sandbox_init`, Windows an AppContainer without capabilities and a job object. The first start therefore lets this container read the program folder, but no folder with photos or settings. JPEG, PNG and WebP are still decoded in Rust within the application, with a limit on the pixels.

**exiftool** also reads prepared files, and has run code from them before. It has to open and write files, so it cannot be locked in like this. On Linux, seccomp forbids it connections and access to the memory of other processes (`backend/app/exiftool_start.py`). With `APP_ENV=prod`, the application also hides its own environment from other programs of the same user. Code that takes over exiftool could still read and change the files of Arciva. Versions with a known error copy no metadata.

**Alternatives**: A container for each photo (too slow, and not available in the desktop application). WebAssembly builds of the libraries (much slower on a Raspberry Pi, and none is maintained for RAW). Only updating quickly (does not help before an error is known).

**Consequences**: Developing takes about as long as before, because the pixels are passed on without encoding. Each running child needs about 100 MB, so there are at most two of each kind, and they end after a minute without work. A child reads up to 200 photos: one that was taken over could change the results of the next ones, but cannot send them anywhere.
