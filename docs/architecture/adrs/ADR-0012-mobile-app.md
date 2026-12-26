# ADR-0012: The App for Phones Shows the Web Interface under the Address of the Server

**Status:** Changed by [ADR-0018](ADR-0018-local-library.md): also without a server. This part is not built yet

## Context

The app for phones needs the photos of the device, work in the background and a start without a connection. A browser offers none of that. Writing the interface again for Android and iOS would double all later work.

If an app shows web pages of its own, they usually have an address such as `https://localhost`. Requests to a server then come from another origin: the login cookie is not sent, pictures in `<img>` fail, and every server would need CORS settings for the app.

## Decision

- The interface in `frontend/` is part of the app, shown in a WebView with Capacitor.
- The WebView gives it the address of the server that the user has chosen. The app answers requests for pages, scripts and styles itself. Only `/v1`, `/auth` and `/health` go to the server.
- Everything that a browser cannot do is written in Kotlin, later also in Swift, as small plugins. The interface reaches them through `frontend/src/shared/native.ts`, and works without them.
- Rendering and synchronisation will be shared Rust code.

## Consequences

- Login, pictures and uploads work as in a browser, and the server needs no change.
- The interface opens without a connection.
- Data that the interface stores on the device belongs to one server. Changing the server starts with an empty one.
- The app and the server can have different versions. The API has to stay compatible with older apps.
- New paths of the API outside `/v1` have to be added to `ServerRequests.kt` and `PageRequest.swift`.
- iOS does not let an app answer for a web address. There, the interface has the address `arciva://server`, and the app passes its requests on to the server and keeps the login. This needs little code, so the app for iPhone works without Capacitor and gives the interface the same functions itself.
- HTTP is allowed, because many servers at home have no HTTPS. The app tries it on its own only for addresses in a home network.
