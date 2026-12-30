## Why

The desktop launcher checks every 50 ms whether its local server is listening.
For each resource, pywebview 6.2.1 calls into Python on both platforms. On
Windows it also copies request and response headers that Arciva never reads.
A minimized window still needs to finish saves and transfers.

## What Changes

- Signal readiness from the local server and stop the server owned by the
  launcher on every normal return and exception from the window.
- Avoid unused request callbacks in Qt and WebView2 while keeping browser
  caching, sign-in, downloads and folder selection intact.
- Reduce resource use while idle without suspending the page or the server.

## Impact

- Affected spec is app-delivery.
- Changes are confined to the desktop launcher and tests. No new settings,
  dependencies, browser flags or changes to network and account permissions.

## Verification

Measure from the return of Uvicorn's startup until the launcher can proceed.
Use a fresh loopback socket each time and a minimal ASGI lifespan to isolate
that delay. Time loading the first visible photos separately.

Use a temporary profile for each shell. Request each private, versioned resource
twice and count requests at the server. Repeat with `no-store`, which must reach
the server both times. Check the same URLs with Edge or Chromium on the same
server. Retain the browser's disk cache policy, including automatic sizing.

Minimize during a save and an export. Restore to normal and maximized windows.
Check that the page stays loaded, the edit persists and the export finishes.
On Windows include the browser, renderer and GPU processes in memory readings.
On Linux check Qt's visibility changes and the profile's HTTP cache type.
