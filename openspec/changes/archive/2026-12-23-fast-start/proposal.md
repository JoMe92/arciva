# Fast start

## Why

Measured on a phone profile (half the speed of the CPU, 60 ms latency, 1.2 MB/s) and with a project of 5,000 photos:

- 28 % of the code that every page waits for is an animation library. It only fades in the loading screen.
- The server answers who the user is, then the code of the page loads, then its data. Each step waits for the one before.
- The start page loads covers with 1024 px for tiles that need 519 px, which is three times the data.
- The list of all photos takes the server 1.1 s, mostly for Python objects and for looking into 5,000 folders one after the other. The browser then blocks for 650 ms.

## What Changes

- The animation library is gone. The loading screen only appears if the start takes noticeably long.
- Page code and first data load at the same time as the login check.
- Browsers may use the 512 px image for tiles up to 600 px.
- The native module writes the list of photos of a project. Python only reads the rows.
- Photos without adjustments share one state in the browser.
- The page says that its language is English, so browsers do not offer to translate it from German.

## Impact

- Specs: `app-delivery`, `project-photo-list`
- Code: `native/src/list.rs`, `services/assets.py`, `services/pairing.py`, `App.tsx`, `shared/api/early.ts`, `Splash.tsx`, `gridImages.ts`
- SQLite stays in Python: two copies of SQLite in one process can damage a database.
