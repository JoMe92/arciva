# Galleries for clients

## In short

- There is **one new idea for the user, not two**: the gallery. It lives in the project, first as a draft, then public. There is no "album" beside it.
- **Push, not a tunnel.** Finished copies go to a small public program. No request of a visitor reaches the home.
- The gallery host is **not trusted**. It holds only what the client may see, and everything that comes back is treated as input of a stranger.
- **One code for both places.** A server that is already public uses the same package inside itself.
- Marks of the client are **kept apart** from those of the photographer. Nothing overwrites a star or a pick.

## What exists, and what it is used for

| Exists | Used for |
| --- | --- |
| Copies of 2048 px without metadata, rendered with the edits of the project | What is published |
| Link with 256 random bits, fingerprint and encrypted secret in the database | Stays as it is |
| Password, limits for wrong ones, visit of 24 hours | Moves into the shared package |
| Selection with notes, picks or a new project from it | First kind of feedback |
| `signed_requests.py`, `identity.py`, codes for one use, comparison of six words | Connection to the gallery host |
| Held requests and pieces of 8 MB of the storage agent | Sending copies, fetching feedback |
| Watermark and full size of the export | Downloads |
| ZIP that is streamed (`originals_archive.py`) | "Download all" |
| Branch `feat/gallery-sender` with the name of the sender, not merged | The page of the gallery |

The idea itself was written down before as step 1 of ["a hosted copy for looking"](../several-computers/design.md#not-built-a-hosted-copy-for-looking).

## The level in the project

Albums in a project were rejected twice: with [library-to-project](../archive/2026-12-23-library-to-project/proposal.md), because "a second, almost equal concept would make the application harder to understand", and with issue #127, which says "Reopen this if a case is missing". Clients are this case. The reason against albums is still right, so this change adds none.

| | A. Album, and a gallery made from it | B. **The gallery is the level** | C. A project in a project |
| --- | --- | --- | --- |
| Ideas to learn | Two | One | One, with exceptions |
| Ratings and edits | Those of the project | Those of the project | Copies that drift apart |
| "Album" | Gets a fourth meaning beside smart album, album of the phone and album of Lightroom | Stays | Stays |
| Work | New tables | Photos of a gallery get stable IDs, which updates need anyway | Start page, archive and backup |

**B.** Its weakness was that a gallery meant "public". A draft solves this: it is a chosen group of photos with a title, and nobody else can see it.

- "Add to gallery" for selected photos, beside "Add to project". A new gallery is made in the same dialog.
- The project has a row of its galleries. An open gallery shows its photos in the grid of the project, with all tools. Its order can be changed by hand.
- "All photos", one tap away, leads back.
- A gallery of the library, without a project, stays possible.
- Several groups for one client are several galleries. A gallery can be duplicated.

German name: "Galerie". What the client chooses is the "Auswahl".

## Architecture

| | Tunnel or relay to the home | The whole application in the cloud | **Gallery host** |
| --- | --- | --- | --- |
| A visitor reaches | Application code at home | The whole application | Only the gallery host |
| Home or laptop is off | Gallery is gone | Works | Works, also for feedback |
| Speed | Upload of the home, for each visitor | That of the provider | That of the provider. The home sends each photo once |
| Lies at the provider | Nothing, or it reads along | All previews, places, faces | Copies of published galleries |
| Fits the desktop application | No | No | Yes |

The strongest argument for a tunnel is that nothing is stored elsewhere. But most tunnels end the encryption at the provider, which then sees the same photos. Details are in [research.md](research.md).

```
 Client's browser ──HTTPS──▶ Gallery host ◀──signed requests, HTTPS── Arciva at home
                             copies, feedback                         library, originals
```

**The program.** `arciva gallery-host` is one process with SQLite and a folder, behind Caddy. It has no login page, no accounts, no decoder of photos and no model. 1 GB of memory is the goal, to be measured.

**One package.** `backend/share/` has the routes for visitors, the rules and the store. The gallery host is this package with the protocol below. The server includes the same package for galleries at its own address, and hands over the data directly. So a public server needs no gallery host, and there is no second implementation.

**Providers.** A container binds nobody to one company. The first way is Fly.io, the second a small server in the EU with Docker and Caddy. Storage goes through a small interface, so S3 can follow. A version for Cloudflare Workers would be cheaper, but needs a second store, another check of passwords and a US company. Not now.

## Data

| Table | Content |
| --- | --- |
| `galleries` | Added: `published_at`, `revision`, `host_id`, `text`, `sender`, `cover`, `download_size`, `embed_token`, allowed websites, which feedback is wanted |
| `gallery_photos` | `id`, `gallery_id`, `asset_id`, `link_id` (empty without a project), `position`, `number`, `version`, size, crop and turn of the published version, `removed_at` |
| `gallery_visitors` | `id` made by the gallery host, `name`, `first_seen`, `sent_at`, `message` |
| `gallery_marks` | Visitor, photo: `chosen`, `stars` |
| `gallery_comments` | Visitor or owner, photo or empty, version, `text`, `shape`, answer to, `done_at` |
| `gallery_hosts` | Address, keys, last contact, place in the feedback |

- `link_id` leads to ratings and edits, because they belong to the photo **in the project**. A photo that is removed from the project leaves the gallery with it.
- `number` is what visitors see. It never changes and is never given again.
- All rows are limited to the user through their gallery, with tests for a second account.
- `gallery_choices` becomes a visitor without a name. Files and links of today stay at the address of the server. A gallery that moves to a gallery host gets a link with the address of the host.
- A project backup contains drafts: title, photos, order. It leaves out links, passwords and feedback, because a restored project can belong to somebody else.

## Publishing and updating

1. "Publish" renders the copies as today, and adds full size and watermark if wanted.
2. The server sends a **description** of the state it wants: texts, end, options, photos with number, version, size and SHA-256.
3. The gallery host answers which files are missing. They follow in pieces of 8 MB and are compared with their SHA-256.
4. When all are there, the gallery host changes to the new state in one step. Visitors never see half a gallery.

The same description can be sent any number of times. So an interrupted upload continues, and a lost gallery host can be filled again.

**The draft goes on.** If photos were added, removed or edited since, the gallery says "3 changes not published". "Update" sends only those. Today's rule stays: no edit gets out by itself.

**A photo leaves at once:** from the trash, from the project, or taken out by hand with "Remove from the published gallery". These are orders of their own and do not wait for an update.

**Sizes, estimated with 1 MB per copy and 15 MB in full size:** 30 copies are 30 MB, or half a minute at 10 Mbit/s. In full size they are 450 MB, or 6 minutes.

## Connection

| Step | How |
| --- | --- |
| First contact | The gallery host prints a code for one use when it starts. The owner of the server enters address and code. Both make keys, and the owner compares six words |
| Each request | Signed as for the storage at home. The gallery host stores only the public key. Its answers are signed too |
| Desired state | `PUT` of the description with a rising `revision`. An older one is refused |
| Feedback | The gallery host numbers all events. The server asks for "everything after 812" and waits up to 20 seconds. It confirms after storing, and only then events are removed |
| Answers | The server sends comments of the owner like the rest of the state |
| Several servers | One gallery host can serve several servers. Each key sees only its own galleries |

**The end works without the home.** The gallery host checks the end with each request, and deletes files and feedback of ended galleries. Feedback that was not fetched is kept for 30 days without being shown to visitors.

**If the home disappears for good,** galleries without an end would stay forever. So the gallery host takes galleries offline after 90 days without any contact with their server, and deletes them after 30 more.

**Failures**

| What | What happens |
| --- | --- |
| Home is off | Visitors notice nothing. Feedback waits |
| Gallery host is off | Visitors see nothing. The server tries again, and the gallery shows since when |
| Delete while it is off | The gallery is marked "Still public until the gallery host answers". The order is repeated |
| Gallery host is lost | A new one is connected and filled. Links stay if its name stays. Feedback that was not fetched is lost, normally of the last minute |
| Key of the server is lost | Disconnect on the gallery host, connect again |

## Feedback

**Who.** Before the first mark, the page asks for a name. No email, no account, no password of their own. A cookie remembers the visitor on this device. A name is not proven, and the interface does not pretend it is.

**Each visitor has their own selection.** That changes today's rule of one selection for all. picdrop and Capture One show why: with shared marks, the last one overwrites the others. The photographer sees all together ("chosen by 2 of 3") or one person.

| Kind | How |
| --- | --- |
| Choose | As today, with an expected number that is a wish and no limit |
| Rate | 1 to 5 stars, off unless the owner turns it on. Beside choosing, it often only asks the same question twice |
| Comment | On a photo or the whole gallery, with answers. Seen by all visitors, unless the owner turns that off |
| Mark | A comment with a shape: point, area, arrow or a free line |
| Finished | "Send" ends this visitor's selection until the owner opens it again. Comments stay possible |

**Marks.** A shape is a list of numbers from 0 to 1, relative to the published copy, never a picture. At most 200 points for each line. A tap for a point is the first way on a phone, because drawing with a finger covers what it draws. All shapes work there too.

**In Arciva**

- The photos show a sign of the client, apart from stars and picks. Filters: "Chosen by the client", "With comments", "Open comments".
- The open photo shows the thread. "Done" closes a comment.
- **While editing,** the marks can lie over the photo. For this, `gallery_photos` keeps crop and turn of the version that was commented. If the photo was cropped since, the place is calculated. If it is outside, it is said.
- As today: take the selection as picks, or make a project of it. New: copy the list of file names for other programs.
- Marks of clients are never written into files.

**Rounds.** A new version keeps the comments. "Version 1" stands at the older ones, and their marks are shown on the photo as it is now, if the crop is the same.

## Downloads

| Choice | What |
| --- | --- |
| Off | Default, as today |
| Web | The copy of 2048 px |
| Full size | Edited JPEG in full size, without metadata. Sent to the gallery host only with this choice |

- Originals and RAW files are never offered.
- The gallery host streams the ZIP from finished JPEG files without compressing. Nothing is stored twice.
- "Only chosen photos" for downloads can follow later.
- A watermark is drawn into the copies of 2048 px. With it, downloads in full size are a new version after the selection.

## The page

- Contents: title, text, cover, photos, sender, logo, end, links to imprint and privacy notice. Without a sender, nothing tells who shares, as today.
- **Never by itself:** client and note of the project. They may hold what the client should not read. Only the title is suggested.
- A second entry of Vite with the parts of the design system it needs, and only its own texts in German and English. Today a visitor loads the frame of the whole application.
- Built for the phone first: large photos, one hand, slow networks.
- Messengers that load the link get a page with "Gallery" and no title or photo. A visit is counted when the page asks for its data, and not when a messenger looks at the link.

## Embedding

- **A link of its own,** `/embed/{token}`, made only if the owner wants it. It stands in the source of a public website, so it must not open anything but looking. The link for the client stays secret.
- Only looking. No names, comments, selection or downloads. "Open the gallery" is not offered, because it would tell the secret link.
- Not possible together with a password. So no cookies are needed in the frame.
- `frame-ancestors` names the websites the owner allows. Everything else, and Arciva itself, stays closed for frames.
- The dialog gives a finished `<iframe>` to copy.

## Notices

1. In Arciva: the mark in the navigation exists, and the project and gallery get one as well.
2. On the phone: the app for Android.
3. By email: needs settings for a mail server, which Arciva does not have yet. Only to the owner. The client gets the link from the photographer.

Several events within 15 minutes become one notice.

## Collisions

- [#463](https://github.com/JoMe92/arciva/pull/463) changes the pages, the routes and the specification of galleries. It should be merged before part 1.
- [#458](https://github.com/JoMe92/arciva/pull/458) puts smart albums above the photos of the library. Another reason not to call this level an album.
- [#457](https://github.com/JoMe92/arciva/pull/457) works without a server. Galleries need one.

## Open questions

| Question | Recommendation |
| --- | --- |
| Gallery or album as the name? | Gallery, see above |
| Where should the first gallery host run? | Decided: Fly.io, region Frankfurt. The container stays able to run on any server. Which account and domain is open |
| Do visitors see each other's comments? | Yes, with a switch. Couples and teams decide together |
| 90 days without contact, then offline? | Yes, as a setting of the gallery host |
| Encryption that the gallery host cannot open? | Not now. It would cost ZIP on the server and embedding, and the page itself comes from the same host |
| A central gallery host for all users of Arciva? | Not now. It makes the project a host of strangers' photos, see [security.md](security.md#law) |
