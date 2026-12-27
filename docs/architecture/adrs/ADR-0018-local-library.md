# ADR-0018: The App for Phones Has a Library of Its Own

**Status:** Accepted, being built

## Context

Photos of a phone shall be rated and edited before their backup, and the app shall work without a server. Until now, the app only repeats what a server has said before ([ADR-0012](ADR-0012-mobile-app.md)). It knows no photo, project or change that the server does not know.

The phone already makes pictures, edits and exports itself. What it lacks is the memory. The ways to get one were compared in [research.md](../../../openspec/changes/phone-photos/research.md): the server inside the app, answers in Kotlin and Swift, shared Rust code, or a library in the interface.

## Decision

- **The interface answers its own requests.** All requests for JSON pass `send` in `frontend/src/shared/api/send.ts`. There, a local library in TypeScript answers for what only the phone has, in the way a server would. The rest of the interface does not know who answered. ESLint refuses `fetch` outside of `shared/api/`.
- **The app keeps the data.** Photos, projects, stars, flags, labels, edits and all waiting changes are rows in a SQLite file of the app. A small plugin reads and writes rows, several of them in one transaction, and knows nothing of their meaning. The storage of the WebView holds nothing that must not be lost.
- **Pictures do not pass TypeScript.** They have addresses below `/_phone/` that the app answers.
- **Photos stay in the gallery.** The library points to them, and never copies or changes them.
- **The phone makes the IDs** of its photos and projects. For a photo, this is a wish: the server names the ID that counts, and the library follows in one transaction.
- **Only the interface sends changes,** while the app is open. The background sends files, with stars, flag and label.
- **The library belongs to nobody, or to one account on one server.** It remembers the key of the server and the account. Another account or server never sees it without being asked.
- **The same tests ask the local library and the real server,** and compare the answers. The questions and the answers of the server are in a file, so that the tests of the interface need no server.

## What changes in ADR-0012

- The app also works without a server. Then the interface has the address `https://arciva.invalid`, which no server can have.
- With a server, the interface still has the address of this server. An address that stays the same would be simpler for the storage of the page. But Android does not give an app the content of requests that change something, so the page has to send them to the server itself, and from another address every server would need CORS settings for the app.
- So connecting a server changes the address, and with it the storage of the WebView. Nothing is lost, because it holds no data of the library any more. Settings of the interface that matter, such as light or dark, are carried over.
- Data on the device still belongs to one server. A library that began without one is taken over when the user connects.
- Synchronisation is TypeScript for now, not shared Rust code. The part that answers can become Rust later, behind the same function.

## Alternatives

- **The Python server in the app:** many of its packages have no build for Android, and Android stops processes in the background.
- **Answers in Kotlin and Swift:** the same logic three times.
- **Shared Rust code at once:** the goal, but it means writing most of the server again first.
- **IndexedDB:** belongs to one address, and it is not certain that Android never empties it. Fine for a copy, wrong for the only one.

## Consequences

- There are two implementations of about 30 requests, which can drift apart. The common tests are there to prevent that. A change of one of these requests on the server needs the same change in the local library.
- What the local library cannot answer is hidden in the interface, in the same way as what an older server cannot do.
- A lost phone loses the edits that no server has. The app says so, and can save them as a file.
- The iPhone needs the same small plugin, and no second library.
