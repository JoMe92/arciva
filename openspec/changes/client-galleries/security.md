# Security and privacy

The rule is the one of the [storage at home](../cloud-app-home-storage/security.md): **assume that the gallery host is taken over one day.** Then an attacker sees the published galleries, and gets no step further.

## What an attacker can reach

| Taken over | Can | Cannot |
| --- | --- | --- |
| **Link of a gallery** | See this gallery and write in it, until it ends. With a password: nothing | Other galleries, the library |
| **Embedding link** | See the photos in the size of the web | Comments, names, downloads, the link of the client |
| **Gallery host** | See and change published copies, names, comments. Read passwords that are typed from then on. Invent feedback | Reach the home, other photos, originals, places, file names, accounts, `SECRET_KEY` |
| **Provider of the host** | The same, if it wants to | The same |
| **Server at home** | Everything, as today | – |

What cannot be prevented: a gallery host that was taken over can show visitors a false page. So it gets a name of its own, not the one of Arciva, and the page never asks for anything but the password of the gallery.

## What lies on the gallery host

| There | Never there |
| --- | --- |
| Copies without metadata, in full size only if wanted | Originals, metadata, places, file names |
| Texts of the page | Client and note of the project |
| Fingerprint of the link | The link itself, except while a visitor uses it |
| Hash of the password, made for this host | The hash that the server uses |
| SHA-256 of the key of the server | A secret that opens the home |
| Names, marks and comments until they are fetched, and as long as the gallery shows them | Accounts, library IDs |

## Measures

**Link and password**

- 256 random bits, fingerprint only, `noindex`, `no-referrer`, never in logs. The example for Caddy turns off its access log.
- Ended, deleted, offline and unknown galleries give the same answer.
- With a password, nothing is visible before it, not even the title.
- Argon2id with less memory than at home, so that it fits a small server. The value is chosen after measuring. The server makes this hash when the owner sets the password. **Galleries that already have one need it entered again to be published.**
- Limits for each address and each gallery as today. The gallery host has to know the real address behind its proxy, and refuses to start in public without that setting.
- A new password ends all visits.

**What visitors write**

- Text is shown as text. Shapes are checked numbers. No HTML, no links that open by themselves, no pictures.
- Limits: 2,000 characters per comment, 200 points per line, 60 changes a minute per visitor, 5,000 comments and 200 visitors per gallery. Then the page says that no more fits.
- The owner can delete comments, block a visitor, and close the feedback.
- The gallery host accepts writing only from its own page (`Origin`), with small bodies.

**What the server at home believes**

- It checks everything it fetches as if a stranger had sent it: known gallery, known photo, sizes, numbers, limits. An unknown event is left out and counted.
- Feedback only ever writes into the tables of galleries. No event can start an export, change a star or delete anything.
- The assistant treats comments as data. They must not reach it as orders.
- Only the owner of the server sets the address. It has to be HTTPS, and redirects are not followed.

**The program**

- No decoder of photos: it never opens a file, and checks only SHA-256 and size. It runs without root, with a read-only system.
- 50 MB of the volume stay free for the database.
- Updates are the task of whoever runs it. Arciva shows when the version of the gallery host is old. Both sides have to understand one version before.

**Files that visitors load**

- Every picture is rendered again from its pixels. What was hidden in an original does not come along.
- Visitors cannot send files. The gallery host takes files only with the key of the server, and compares their SHA-256.
- The server at home never loads a file from the gallery host for use, only text and numbers.
- **Samples:** Arciva loads some pictures through the public link from time to time and compares their SHA-256. This finds simple changes. A clever attacker can answer Arciva differently than others.
- **Emergency:** one button takes all galleries offline. A host that was taken over can ignore it, so the instructions say how to stop the application at the provider.

**On Fly.io**

- Other applications in the same organisation reach the machine through the private network and can invent addresses in `Fly-Client-IP`. That weakens the limit for wrong passwords, nothing else. The personal organisation is fine if only trusted applications run in it.
- The token for the setup can do everything in the account. Arciva uses it once, never stores or logs it, and the instructions say to delete it.
- A second factor for the account. Whoever has the account has the gallery host.
- HTTPS ends at the proxy of Fly.io. One machine, one volume, region Frankfurt. Caddy is not needed there.
- A limit for traffic in the program, because every GB costs. Whether Fly.io can stop at a fixed sum was not found out.
- Before the first real client, somebody independent should read the code.

## Deleting

| When | What |
| --- | --- |
| Gallery deleted | Files and feedback on the host at once, or when it can be reached |
| End | Closed at once by the host itself, files deleted within an hour |
| Photo in the trash or out of the project | Closed on the host. It comes back if it is restored |
| Account locked | All its galleries offline |
| Account deleted | All its galleries deleted |
| 90 days without contact | Offline, deleted after 30 more |

Snapshots of the provider can keep files longer. The instructions advise against snapshots for this server: there is nothing on it that cannot be sent again.

## Law

> For orientation, not legal advice. Paragraphs were read where [research.md](research.md#law) says so. Before Arciva gives such hints to its users, somebody who knows the law should read them.

- **Photos of people are personal data.** The photographer decides about them, and needs a contract for processing with the provider of the host (Art. 28 GDPR). Providers offer these ready to sign.
- **Place:** a provider in the EU avoids the question of transfers. The framework for the USA is in force, but an appeal against it is open at the Court of Justice.
- **Imprint:** § 5 DDG asks for one for commercial digital services. A gallery of a business should link to it, so the page has fields for imprint and privacy notice.
- **Cookies:** two, for the visit and for the name. Both only do what the visitor asked for, which § 25 (2) TDDDG exempts from consent. No statistics about persons, nothing from third parties.
- **Addresses** of visitors are only in memory, for the limits. The database never gets them.
- **Names and comments** are deleted with the gallery. The owner can delete a visitor with everything they wrote.
- **A central host** would make the project a hosting provider under the Digital Services Act: a way to report content, a contact, and acting on reports, also for small operators. That is the main reason against it.
