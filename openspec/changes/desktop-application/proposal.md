## Why

Arciva needs Docker, Postgres and Redis, and shows itself only in a browser. That fits a Raspberry Pi without a screen, but not a computer somebody works at. It should run on Windows, Linux (x64 and ARM64), WSL and the Mac as one program with its own window, and still be open to the phone.

## What Changes

- One program contains server, worker and window. It uses SQLite and needs neither Redis nor Docker.
- `arciva` opens a window with the web view of the system (Windows, macOS) or Qt (Linux). `arciva serve` runs without a screen.
- A switch in the settings opens the same library to the phone and other devices.
- Packages for all systems are built and tested on computers of GitHub: the tests of the backend, the built program, and its window.
- Docker with Postgres and Redis works as before.

## Decisions

- **PyInstaller and pywebview, not Tauri or Electron:** the backend is Python, so it has to be packed anyway. This way there is one process and one language.
- **Jobs in memory:** the database knows which photos wait, so nothing is lost when the program ends.
- **Two entrances:** the window uses a port only this computer reaches. The network gets another one, which only a logged-in user can open. Nobody else can create the first account that way.
- **iPhone:** the web application on the home screen. An application for the App Store needs a Mac and a paid account at Apple.
- **No Intel Mac:** there are no packages of rawpy and ONNX Runtime for it.

## Impact

- Affected specs: desktop-application (new)
- Affected code: jobs, start of the API, exiftool, settings; new `backend/desktop` and `packaging`
