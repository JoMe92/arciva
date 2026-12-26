# ADR-0018: Galleries for Clients Are on a Server of Their Own

**Status:** Accepted

## Context

Clients open a gallery with only a browser. Many servers cannot be reached from the internet, and those that can answer strangers with the whole application. The home should stay closed.

## Decision

- A small program, the [gallery host](../../gallery-host.md) (`backend/share`), shows galleries. It gets copies without metadata, never opens a photo, and never imports `backend/app`.
- Arciva always calls. The gallery host has nothing with which it could reach the home.
- Nothing is queued. Arciva compares what a gallery should look like with what was accepted last, so a lost request is made again, and doing one twice changes nothing.
- The gallery host is not trusted. Its answers are checked like the input of a stranger, and only change the feedback of a gallery.
- The connection is HTTPS with a random key, of which the host only has the SHA-256. The storage at home uses [signatures](ADR-0017-storage-at-home.md), because there the proxy of a provider could use a token against originals. Here a stolen key only reaches what the provider can read anyway.
- Arciva sets the host up at Fly.io with a token that it uses once. Every other server with Docker works as well.

## Alternatives

- **A tunnel to the home:** every visitor would reach the application at home, and the gallery would be gone when it is off.
- **The whole application in the cloud:** previews, places and faces of all photos would be there.
- **A central host for all users:** would make the project a host of the photos of strangers.

## Consequences

- Whoever takes over the gallery host sees and can change published galleries and feedback, and gets no further.
- What visitors say is fetched when the owner looks, otherwise every 30 minutes, so that the machine at Fly.io can sleep.
- Two pages show galleries for now: the one of the gallery host, and the older one at the address of the server.
