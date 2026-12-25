# Research

How others connect a service on the internet with storage at home, what has been attacked, and what was tried for Arciva. State: 25 December 2026. The results are in [design.md](design.md) and [security.md](security.md).

## In short

- **The usual way is a program at home that calls out.** All services that were looked at do that, for the same reason: no open port.
- **Good ones let the home decide.** Azure Arc has a list at home of what the cloud may do, "even" for its own administrators. This is the model for the limits of the storage agent.
- **Photo programs that keep originals at home show smaller copies elsewhere.** Lightroom Classic and Mylio do so.
- **Nobody recommends a network drive over the internet.**

## Programs that connect a home with the internet

| Program | Connection | Rights | Lesson for Arciva |
| --- | --- | --- | --- |
| [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) | Started at home | Login of the connector | Reaches whole programs, which is more than needed here |
| [Tailscale](https://tailscale.com/kb/1324/grants) | Started at home, direct if possible | Nothing is allowed until a rule says so | Good for way A. For D, it would connect the cloud with the home network |
| [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) | Public address, encryption ends at home | Three ports, limited speed | A way for galleries with the server at home |
| [GitHub runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners) | Only out, port 443 | Work from strangers [can take over the computer for good](https://docs.github.com/en/actions/reference/security/secure-use) | The agent runs no foreign programs |
| [Azure Relay](https://learn.microsoft.com/en-us/azure/azure-relay/relay-hybrid-connections-protocol) | One small connection for orders, another one for large data | Token that may only listen | The same separation |
| [Azure Arc](https://learn.microsoft.com/en-us/azure/azure-arc/servers/security-overview) | Only out, port 443 | List at home of what is allowed. The cloud cannot change it | The limits of the agent |
| [Plex Relay](https://support.plex.tv/articles/216766168-accessing-a-server-through-relay/) | Both sides call a server in between | Cannot read the content, 2 Mbit/s | – |
| [Synology QuickConnect](https://cndl.synology.cn/download/Document/Software/WhitePaper/Os/DSM/All/enu/Synology_QuickConnect_White_Paper_enu.pdf) | Direct if possible, else in between | Its web portal decrypts the traffic if there is no direct way | Read who can see what |
| [Home Assistant Cloud](https://github.com/NabuCasa/snitun) | Started at home | Passes on encrypted connections | – |

## Programs that keep originals in one place

| Program | Originals | Elsewhere | Lesson |
| --- | --- | --- | --- |
| Lightroom Classic (excerpts only) | At home | Smart previews that can be edited. Changes reach the originals later | Editing without originals is accepted by photographers |
| [Mylio](https://manual.mylio.com/topic/set-a-device-sync-policy-preset) | On "vaults", at least two recommended | Smaller photos, or only thumbnails | A second storage is worth a part of its own |
| [Nextcloud](https://docs.nextcloud.com/server/latest/admin_manual/configuration_files/external_storage_configuration_gui.html) | On external storage | – | A file renamed outside counts as deleted and new, and loses its comments. Arciva knows files by SHA-256 |
| [rclone](https://rclone.org/commands/rclone_mount/) | In the cloud | Cache on the disk | A cache can grow over its limit, so the limit needs room |
| [AWS File Gateway](https://docs.aws.amazon.com/filegateway/latest/files3/what-is-file-s3.html), [Azure File Sync](https://learn.microsoft.com/en-us/azure/storage/file-sync/file-sync-cloud-tiering-overview) | In the cloud | Cache in the company | The opposite direction |
| [Ente](https://ente.com/architecture/) | Encrypted in the cloud | [Search is calculated on the devices](https://ente.com/ml/) | A server that cannot read photos cannot develop, search or export them |

## Network drives over long distances

- NFS repeats without end by default (`hard`). With `soft`, it gives up, which can damage files without a message. `sec=sys` believes the other side which user it is. [Manual](https://man7.org/linux/man-pages/man5/nfs.5.html)
- SMB encrypts from version 3 on, and may repeat for minutes. [Azure Files](https://learn.microsoft.com/en-us/azure/storage/files/files-smb-protocol)
- One user reports 10 to 20 seconds for each small file with a delay of 200 to 500 ms, also through a VPN. [Forum of TrueNAS](https://forums.truenas.com/t/blazing-fast-smb-share-with-long-ping/30023). This is one report, not a measurement.

## Limits for uploads

Cloudflare accepts 100 MB for each request in its free plan, see [error 413](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/4xx-client-error/error-413). Its [terms](https://www.cloudflare.com/service-specific-terms-application-services/) allow it to limit those who mostly send pictures or other large files through its CDN. Whether that includes a tunnel is not clear.

Fly.io names no limit for a request in its [settings](https://docs.fly.io/reference/configuration). `idle_timeout` can be set, and people in its forum report 60 seconds as the default.

## Signed requests

| Way | Protects | Does not |
| --- | --- | --- |
| [Links that end](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) (S3) | Time | Whoever has the link can use it again until then |
| [DPoP](https://www.rfc-editor.org/rfc/rfc9449.html) | A stolen token is useless without the key | Content of the request |
| [Certificates on both sides](https://www.rfc-editor.org/rfc/rfc8705.html) | The same | Ends at the proxy of the provider |
| **[Signed requests](https://www.rfc-editor.org/rfc/rfc9421.html)** | Method, path, time, number and content, also through a proxy | Reading by the proxy |

The last one is chosen, as the proxy of the provider ends HTTPS.

## Fly.io

| Fact | Source |
| --- | --- |
| Volumes: $0.15 per GB and month, 500 GB at most, on one computer, not copied, encrypted by default | [Prices](https://docs.fly.io/about/pricing), [Volumes](https://docs.fly.io/reference/volumes) |
| Snapshots every day, kept for 5 days, up to 60 | [Volumes](https://docs.fly.io/reference/volumes) |
| Machines run in Firecracker, SOC 2 Type 2 | [Security](https://docs.fly.io/security/security-at-fly-io) |
| The customer is responsible for the image, settings, tokens and keys | [Who does what](https://docs.fly.io/security/shared-responsibility) |
| Tokens for one application with an end exist. The default is 20 years | [Tokens](https://docs.fly.io/security/tokens) |
| Secrets cannot be read back, but whoever may publish can print them | [Secrets](https://docs.fly.io/reference/secrets) |
| Applications of an organisation reach each other | [Private network](https://docs.fly.io/networking/private-networking) |
| `X-Forwarded-For` "must be treated with caution", `Fly-Client-IP` is recommended if no other proxy is in front | [Headers](https://docs.fly.io/networking/request-headers) |
| PostgreSQL as a service: $4 without help and point-in-time recovery, then $38 | [Prices](https://fly.io/pricing.md) |
| Object storage of Tigris: $0.02 per GB and month, no cost for traffic. One of its pages also says $0.025 | [Tigris](https://tigrisdata.com/pricing), from an excerpt |

## Known attacks

### On programs that read photos

Every reader that Arciva uses had serious errors, new ones also in 2026. A selection:

| Reader | Error | Effect |
| --- | --- | --- |
| ExifTool | [CVE-2021-22204](https://nvd.nist.gov/vuln/detail/CVE-2021-22204) | A prepared file runs a program. Through it, [GitLab servers were taken over](https://rapid7.com/blog/post/2021/11/01/gitlab-unauthenticated-remote-code-execution-cve-2021-22205-exploited-in-the-wild) without a login |
| libwebp | [CVE-2023-4863](https://nvd.nist.gov/vuln/detail/CVE-2023-4863) | Writes outside its memory, was used by attackers |
| libheif | [CVE-2026-120208](https://github.com/strukturag/libheif/security/advisories/GHSA-x8r2-mggj-j6wr) | The finder ran programs on a WordPress server with a picture |
| LibRaw | [CVE-2026-150694](https://nvd.nist.gov/vuln/detail/CVE-2026-150694) | Writes outside its memory with a CR3 file. An example is public |
| FFmpeg | [CVE-2026-70632](https://nvd.nist.gov/vuln/detail/CVE-2026-70632) | The same, already while it looks what the file is |
| Pillow | [Advisory](https://github.com/python-pillow/Pillow/security/advisories/GHSA-78g4-xqwv-q3g8) | The error was in a library **inside the package**. Updates of the system do not help there |

Lesson: updates alone are too late, as errors are known before all have a fix. So the readers need walls around them, and somebody has to look at the versions inside of packages as well.

### On programs like Arciva

| Program | Error | Does Arciva have the same weak point? |
| --- | --- | --- |
| [Immich](https://github.com/immich-app/immich/security/advisories/GHSA-wwfq-95jq-3m3c) | The name of the camera in a photo leads to a path outside the folder | Folders come from account, date and file name, not from the camera. The agent checks paths again |
| [Immich](https://github.com/immich-app/immich/security/advisories/GHSA-q89f-h332-8q2h) | An SVG reaches a converter and runs programs | SVG is not accepted |
| [Immich](https://github.com/immich-app/immich/security/advisories/GHSA-gjj9-fvfp-jw63) | Shared links show the place of photos | **To be checked** for each new function of galleries |
| [Immich](https://github.com/immich-app/immich/security/advisories/GHSA-72rm-x7xr-v679) | The recognition service has no login | Helpers and the agent have one, and no open port |
| [Nextcloud](https://github.com/nextcloud/security-advisories/security/advisories/GHSA-5gv7-hw69-w6px) | Shared smart albums show more than was shared | To be checked with each new kind of album |
| [Photoview](https://nvd.nist.gov/vuln/detail/CVE-2026-96271) | Users can share albums of others | Tests with a second account, required for every query |

Three patterns come back: a missing check of the owner, shared links that say too much, and converters that get any file.

### Attacks on storage at home

| Attack | Way in |
| --- | --- |
| [DeadBolt](https://www.qnap.com/en-us/security-news/2022/qnaps-response-action-and-statement-to-recent-deadbolt-attacks), 2022 | The **photo program** of QNAP on devices that could be reached from the internet. QNAP advises against port forwarding and UPnP, and for snapshots |
| [Qlocker](https://www.qnap.com/en-us/security-advisory/qsa-21-12), 2021 | The **backup program** of QNAP. Reported to have deleted snapshots as well (excerpt) |
| [SynoLocker](https://www.synology.com/en-global/security/advisory/SynoLocker), 2014 | An old version of the system. Nobody can bring the files back |
| [Synology Photos](https://www.synology.com/en-us/security/advisory/Synology_SA_24_19), 2024 | Commands could be run through the photo program |

Lesson: the NAS must not be reachable, and snapshots alone are not enough. A copy that is not connected belongs to it.

### On the supply chain

| Incident | What happened | Lesson |
| --- | --- | --- |
| [xz](https://nvd.nist.gov/vuln/detail/CVE-2024-3094), 2024 | Back door in a library that everybody has | Few packages in the image |
| [ultralytics](https://blog.pypi.org/posts/2024-12-11-ultralytics-attack-analysis/), 2024 | Bad versions through the cache of a build and an old token | No shared cache where something is published |
| [tj-actions](https://github.com/advisories/GHSA-mrrh-fwg8-r2c3), 2025, and [Trivy](https://nvd.nist.gov/vuln/detail/CVE-2026-33634), 2026 | Existing version names suddenly led to other code | Actions by commit, as Arciva does. **Also for the scanner itself** |
| [axios](https://cloud.google.com/blog/topics/threat-intelligence/mitigation-guidance-for-supply-chain-compromise), 2026 | Taken-over account, bad version for about three hours | Wait before taking new versions, no install scripts |
| [keyv](https://esecurityplanet.com/threats/github-account-breach-fuels-shai-hulud-npm-supply-chain-attack/), 2026 | Bad versions **with a valid proof of origin** | A proof says where something comes from, not that it is good |

### Backups that survive an attack

- The British [NCSC](https://www.ncsc.gov.uk/collection/ransomware-resistant-backups/principles-for-ransomware-resistant-cloud-backups) asks for: deleting is blocked or delayed, versions are kept by time and not by number, a second way in, and an alarm when much is deleted or backups stop. `removed/`, the limits, and the warnings of the agent follow this.
- The American [CISA](https://www.cisa.gov/stopransomware/ransomware-guide) asks for a copy without a connection, encrypted, and tried regularly.

## What was tried

`ProxyHeadersMiddleware` of Uvicorn 0.58.0 with an invented `X-Forwarded-For`: with `*`, the invented address counts. With the addresses of the proxy, the right one. See [security.md](security.md#the-address-of-a-visitor). That Fly.io adds to the header is reported in its [forum](https://community.fly.io/t/recommended-setting-for-trust-proxy-on-express/6346) and fits its manual. It was not tried there.

The image in a virtual machine (QEMU with KVM, Linux 6.12, arm64) with the settings of `deploy/fly.toml`, so one process, SQLite, no Redis and a second factor. 12 RAW photos and 12 JPEG files with 17 megapixels and one file with 950 MB were uploaded, then recognised, exported and joined to an HDR photo:

| Memory | Recognition | Least that was free | Result |
| --- | --- | --- | --- |
| 4 GB, 4 cores | On | 1,812 MB | Everything worked |
| 2 GB, 2 cores | Off | 422 MB | Everything worked |
| 2 GB, 2 cores | On | 220 MB | Worked once. In two runs with an earlier version, the system ended the process that reads RAW photos, and once the server too |

- The health check with `Host: localhost` was answered 16 to 19 seconds after the start of the machine, and within 4 seconds afterwards, also under load. Another name got 421, and an account without a second factor 403.
- A file with 950 MB arrived, one with 1,100 MB was refused.
- The processes that read photos were locked in with `seccomp`.
- It also found three errors: a folder in the published images that only root could open, two writers in SQLite that waited for each other, and photos that stayed in work forever after such an error.

## What was not checked

- Nothing ran at Fly.io, and no NAS was available. Unless a trial is named, times are calculated from sizes and 40 Mbit/s.
- Whether the isolation of the decoders works with the kernel of Fly.io, and how its proxy treats large uploads and long requests.
- Whether Fly.io can limit the bill.
- Which NAS can run the image. Older kernels lack `seccomp`, see `backend/app/decoding/sandbox.py`.
- The legal notes are no legal advice.
- Pages were read through a program that summarises them. Lines marked with "excerpt" were not opened.
