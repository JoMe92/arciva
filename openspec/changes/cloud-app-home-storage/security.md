# Security

Who could attack, what each of them can reach, and what has to be done. The rule behind all of it: **assume that the server in the cloud is taken over one day, and plan so that no photo is lost then.**

## In short

- The cloud has to be treated as a place that others can break into. Secrets that open the home are never there.
- The home decides itself. The agent has seven orders, limits of its own, and deletes only after 30 days.
- The most likely ways in are a stolen password, an old version with a known error, and a prepared photo. Not a clever attack on the encryption.
- What cannot be prevented: whoever controls the server sees the previews, places and faces of everybody on it.
- Nobody independent has examined Arciva. That stays a risk for every server on the internet.

## What is worth protecting

| Value | Where | Worst case |
| --- | --- | --- |
| Originals | Home | Deleted or encrypted. Cannot be made again |
| Previews, places, faces, names | Cloud | Seen by strangers. Cannot be taken back |
| Edits, projects, ratings | Cloud, copy at home | Lost |
| Passwords, sessions, keys | Cloud | Used to get at the rest |
| Home network | Home | Used for attacks on other devices |
| Bill of the provider | Cloud | High costs |

## Borders

```
 Internet ──1──▶ Proxy of the provider ──2──▶ Server ──3──▶ Decoders of photos
                                                ▲
                                                4
                                                │
                              Agent at home ────┘──5──▶ NAS ──6──▶ Home network
```

At each border, the right side trusts nothing that comes from the left. Border 4 works in both directions: the server checks the agent, and the agent checks the server.

## What an attacker can reach

| Taken over | Can | Cannot |
| --- | --- | --- |
| **Password of a user** | Without a second factor: everything of this account, also the trash | Other accounts, `removed/` at home |
| **Session in a browser** | The same until it ends or is removed in the settings | Change the password without knowing it |
| **Decoder**, by a prepared photo | Change the pictures it makes, for up to 200 photos | Open files, connect to anything, read secrets |
| **Server process** | See and change everything in the cloud. Read originals up to the limit of the day. Fill the space at home up to the reserve. Put aside photos up to the limit, and give others a new name | Delete or overwrite originals, reach the NAS or the home network, start programs at home, delete backups at home |
| **Account at the provider** | The same, and delete the machine | The same |
| **Proxy or network in between** | See everything, as HTTPS ends at the proxy of the provider. Hold requests back | Send orders or answers of its own, or repeat old ones |
| **Agent**, or the computer it runs on | Read, change and delete the originals. Refuse to work. Send wrong files. **Read the backups, and ask for new ones:** the whole database with addresses, places, faces, and passwords as slow hashes | Log in with what it finds, as sessions are only there as checksums and second factors encrypted, unless it finds out a password. Delete snapshots, if its user has no right to |
| **NAS** | Everything on it | Get into the cloud |
| **Image or a package that Arciva uses** | Everything the server can. In the agent, also what the agent can | Delete snapshots and copies that are not connected |

The last line is why snapshots and a copy elsewhere are not optional: the agent comes from the same place as the server.

## Threats and measures

✅ exists · 🟡 partly · ❌ missing · 🔧 has to be set up by the owner

### Login and sessions

| Threat | Measure | |
| --- | --- | --- |
| Passwords are tried | Slow hash, limits for each account and address, own count for known devices | ✅ |
| **Limits for an address are avoided with an invented one.** See [below](#the-address-of-a-visitor) | Take the address from the proxy only | ❌ |
| Stolen password | Second factor. Exists, but nobody has to use it | 🟡 |
| Second factor is typed into a wrong page | Passkeys, which only work with the right address | ❌ |
| Stolen session | `HttpOnly`, `Secure`, `__Host-`, ends after 14 days without use and 90 days at most, list of devices | ✅ |
| Owner does not notice a login | Arciva tells it on the other devices, also for changed passwords, recovery codes and a second factor that was turned off. Nothing is sent, so only whoever opens Arciva sees it | 🟢 |
| First visitor of a new server creates the owner | Setup code | ✅ |

### Web

| Threat | Measure | |
| --- | --- | --- |
| Foreign script in the page | React, Content Security Policy | ✅ |
| Requests from other websites | `SameSite`, check of the origin | ✅ |
| Photos of other accounts by changing an address | Every query is limited to the user, tests with a second account | ✅ |
| Server is made to call internal addresses | Users cannot give addresses to load from. Has to stay so, and be checked with every new function | ✅ |
| Path outside the folder | Check in `storage.py` | ✅ |
| Link of a gallery becomes known | Long random link, password, end date | ✅ |
| Many or huge uploads | Limits for size, pixels, space and requests. The last two are off by default | 🟡 |
| Server is flooded | Only the provider can stop this. Limits for connections in its settings | 🔧 |
| High bill | One machine, fixed limit for the volume, alarm of the provider if it has one. A full space stops uploads and not the server | 🔧 |

### Prepared files

A photo is a program for the one that reads it. Everybody with an account can upload, and a photographer often gets files of others.

| Reader | Today | |
| --- | --- | --- |
| LibRaw, libheif, FFmpeg | In processes of their own: no files, no network, no secrets, limited memory and time, see [ADR-0011](../../../docs/architecture/adrs/ADR-0011-isolated-decoding.md) | ✅ |
| JPEG, PNG, WebP | In Rust, with a limit for pixels | ✅ |
| ExifTool | Process of its own, without secrets and with limited memory. No connections, and only the file it is asked about: Arciva opens it and hands it over | ✅ |
| ONNX Runtime | In the server. It gets finished pixels, and only models whose SHA-256 is known | ✅ |
| The same readers at home | The agent never opens a photo, it only moves bytes. A helper isolates like the server | ✅ |
| Names and texts in photos | Shown as text. For AI functions they are **not** an order, see below | 🟡 |

AI functions read texts in photos. A photo could contain "delete everything". So an assistant must never get to the orders of the agent, and deleting for good must need a person. On a server on the internet, AI functions should stay off unless they are used.

### Between cloud and home

| Threat | Measure |
| --- | --- |
| Wrong server at the first contact | Code for one use, and six words that are compared on both sides. They rest on random numbers that are fixed first, so nobody can try out keys until the words fit |
| Wrong server later | Known public key of the server, as for helpers today. HTTPS only, no redirects |
| Login of the agent is stolen in the cloud | There is only its public key |
| Request is recorded and sent again | Signature over method, path, time, number and SHA-256 of the content. Each number counts once, times only within a minute |
| Order is changed on the way | Signed by the server, with number and end. So are the answers that say what happens to a photo in `arciva-incoming` |
| Server was restored from an older backup | The agent compares SHA-256 before it moves or puts aside a file, and the server before it takes a file as the original |
| Taken-over server sends orders | Fixed list, limits, 30 days before deleting. Nothing on the server can raise a limit |
| Taken-over server sends prepared files | They are stored, not opened. Only known types, never executable |
| Taken-over server copies all originals | Limit for a day, 20 GB at first. Notice at home. **Slows it down, does not prevent it** |
| Agent as a way into the home network | No open port. Its container reaches the server on port 443 and nothing else |
| Agent sends wrong files | The server compares SHA-256 with its database and refuses |
| Program is changed by the server | The agent never updates itself because of the server |

The format follows [RFC 9421](https://www.rfc-editor.org/rfc/rfc9421.html). The key is of the curve P-256, like the identity of the server. **No cryptography of our own.**

### At home

| Measure | Why |
| --- | --- |
| The NAS is not reachable from the internet: no port forwarding, UPnP off, no QuickConnect or myQNAPcloud for this | See [known attacks](research.md#attacks-on-storage-at-home) |
| A user for the agent that sees one folder, without rights for the administration | It cannot delete snapshots |
| Snapshots every night, kept for 60 days, locked if the NAS can do that | Longer than the 30 days of `removed/`. Attackers of a NAS have deleted snapshots before, so they are not the only copy |
| A copy that is not connected, or in another house | Fire, theft, blackmail, errors in the NAS itself |
| Updates of the NAS by itself, second factor for its administrator | Most attacks used known errors |
| A network of its own for the NAS, if the router can do that | A broken TV should not reach it |

### At the provider

| Measure | Why |
| --- | --- |
| Second factor or login through Google or GitHub with a passkey | This account can do everything |
| An organisation for Arciva only | Applications of one organisation reach each other |
| Token for publishing: for one application, with an end. At Fly.io it is valid for 20 years otherwise | A lost token should be worthless soon |
| Secrets only as secrets of the provider, never in `fly.toml` or the image | Whoever may publish can still read them |
| Image by its digest, and its origin checked with `gh attestation verify` | A changed tag then changes nothing |
| Volume encrypted. This is the default at Fly.io | Helps against stolen disks. **Not against the provider or a taken-over server** |
| No SSH to the outside, access only through the tool of the provider | One door less |

Docker's additional walls from `docker-compose.yml` (`read_only`, `cap_drop`) do not exist at Fly.io in this form. In return, each machine is a virtual one of its own. Whether the isolation of the decoders works there has to be tried before anything is public. The server says in its log if it does not.

### The supply chain

| Threat | Measure | |
| --- | --- | --- |
| Changed package | Fixed versions with checksums for Python, lockfiles for npm and Rust, base images by digest | ✅ |
| Changed GitHub Action | Fixed by commit | ✅ |
| New version with bad content | Dependabot proposes it within a week. A waiting time of some days before taking it is missing, except for security updates | ❌ |
| Known error in a package | Dependabot. No check of the finished image: its Debian packages, and libraries inside of Python packages | 🟡 |
| Errors in our own code | CodeQL runs, but its results are only in a file that nobody opens, and do not stop a pull request | 🟡 |
| Image from somebody else | Proof of its origin is published. It does not say that the content is good | ✅ |
| Nobody knows what is in the image | List of its parts (SBOM) | ❌ |

## The address of a visitor

Found while writing this, and tried with the version of Uvicorn that Arciva uses.

`X-Forwarded-For` tells who a visitor is. Some proxies replace what the visitor has sent, others add to it. Fly.io adds. With `FORWARDED_ALLOW_IPS=*`, Uvicorn takes the **first** address of the list:

| Header that arrives | With `*` | With the addresses of the proxy |
| --- | --- | --- |
| `203.0.113.9` | `203.0.113.9` | `203.0.113.9` |
| `1.2.3.4, 203.0.113.9` | **`1.2.3.4`**, typed by the visitor | `203.0.113.9` |

So behind such a proxy, everybody can invent a new address for each attempt. The limits for an address then do nothing, and the activity shows wrong addresses. The limits for an account, for a second factor and for a whole gallery do not depend on it and still hold.

Behind Caddy with the file from [Configuration](../../../docs/configuration.md#https) this does not happen, as Caddy replaces the header of strangers. Two things are needed:

1. The documentation says when `*` is right. Done with this concept.
2. A setting for the header that the proxy sets itself, for example `CLIENT_ADDRESS_HEADER=Fly-Client-IP`, and a test with an invented address. Part 0.

Both are there now. In the container, `*` only trusts private networks and takes the last address outside of them, and `CLIENT_ADDRESS_HEADER` names the header of the proxy. The table above shows how it was before.

## What is there and what is missing

What has to be done **before** a server is public, also without the rest of this concept:

| | Gap | Size |
| --- | --- | --- |
| 1 | Address of the visitor, see above | Small |
| 2 | ExifTool may open only the file it is asked for, and no connections. No process gets photos of two accounts | Built |
| 3 | `REQUIRE_SECOND_FACTOR=1`: no account without one | Small |
| 4 | Check of the image and all packages on every pull request and every night. Known serious errors with a fix stop a release. Debian brings fixes later than the source, so for readers of photos the version of the source counts | Small |
| 5 | Results of CodeQL are shown at the pull request and stop it | Small |
| 6 | Waiting time of a week for new versions that are no security updates | Small |
| 7 | A notice to the user about logins from new devices and changed passwords | Built in the application. Sending it by email is open |

Later: passkeys, SBOM, and an examination by somebody independent. The last one should happen before Arciva is recommended for the internet.

## Updates

Most successful attacks use errors that are known and fixed. So the time until an update counts more than most walls.

| Kind | Example | Arciva releases | The owner installs |
| --- | --- | --- | --- |
| Is used by attackers, or works without a login | Error in a decoder outside its walls, in the login or the web server | Within 2 days | On the same day |
| Serious, needs an account | Reading photos of others | Within a week | Within a week |
| Everything else | | With the next version | Within a month |

These are goals of a project in free time, not promises. For the owner:

- Notices of new versions are on (**Settings → Updates**, off at first), and the GitHub repository is watched for releases.
- The image is built again when a base image or a Debian package has a serious error, also without a change in Arciva. This does not happen today.
- A deployment that runs by itself every night with the newest version is **not** recommended: a bad version would arrive just as fast. A week later is a good middle, except for security releases.

## Noticing an attack

| What | Where it is seen |
| --- | --- |
| Logins, failed ones, new devices, changed passwords | Activity in Arciva. Also sent home every night with the backup |
| Limits reached, refused orders, unusual reading | **Log and window of the agent.** The server cannot hide them |
| Server or backup missing for a day | The agent warns at home |
| Damaged or missing originals | `check` of the agent |
| High load or traffic | Provider |

What the agent says counts more than what the server says, because an attacker of the server controls the messages there.

## When it happened

1. **Cut the connection.** `arciva storage stop` at home. The originals are safe from this moment.
2. **Stop the machine**, do not delete it. Make a snapshot of the volume, to look at later.
3. **Close the doors.** New password for the provider, remove all tokens, remove the key of the agent.
4. **Find out since when.** Activity in the backups of the last weeks, log of the agent.
5. **Start clean.** New machine, newest version, **new `SECRET_KEY`**, backup from before the attack. The new key ends all sessions and connections.
6. **Look at home.** `removed/`, the list of refused orders, and `arciva storage check`.
7. **New passwords** for everybody, new links for galleries, new keys for AI services.
8. **Tell the people** whose photos were on the server. Whoever offers Arciva to others may have to report it within 72 hours (GDPR, article 33).

This plan has to be tried once, before it is needed. Step 5 is also the test of the backup.

## Privacy

- Faces that are recognised are biometric data. With this concept, they are in the cloud. The recognition of people can be switched off, and should be the choice of each user.
- With a server in the EU and a contract for data processing, the usual rules can be kept. A provider from the USA stays under the laws there.
- Photos that must never leave home do not belong into this library. A project "only at home", without previews in the cloud, would be possible later, but could not be searched or shared.

## Remaining risks

| Risk | Why it stays |
| --- | --- |
| A taken-over server shows all previews | It has to be able to show them |
| Originals can be read slowly, up to the limit | The same way as zoom and export |
| Errors that nobody knows yet | Only walls, quick updates and copies help |
| New photos on a single disk until they are home | Object storage would close this, see design.md |
| The maintainer of Arciva, or their account, is taken over | Proof of origin, waiting time, snapshots, and a copy that is not connected |
