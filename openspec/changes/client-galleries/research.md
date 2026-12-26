# What was looked at

State: 26 December 2026. Pages were read through a program that summarises them, so check numbers before paying for something. Costs are calculated, nothing was deployed or measured.

## Tunnels and relays

| Way | Reads the photos | Price | Against it |
| --- | --- | --- | --- |
| [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/) | Yes | Free, needs an own domain there | [Terms](https://www.cloudflare.com/service-specific-terms-application-services/) allow limits for accounts that serve mostly pictures. Whether this counts for tunnels is not said |
| [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) | No | Free | Only names under `ts.net`, limited speed of unknown size, nothing in front of the server at home |
| [ngrok](https://ngrok.com/pricing) | Yes, on the free plan | Free up to 1 GB a month | A warning page before each site on the free plan |
| [Pangolin](https://docs.pangolin.net/), frp, WireGuard with Caddy | The rented server | From about 5.50 € | The same rented server could hold the 30 copies |

For all of them, requests of strangers reach the home, and the gallery is gone when it is off. Filters for paths fail in practice: in November 2026, Pangolin fixed [a hole](https://github.com/fosrl/pangolin/security/advisories/GHSA-5h3v-3645-78xj) through which its rules could be passed.

[immich-public-proxy](https://github.com/alangrainger/immich-public-proxy) is the best example of this kind: a small program that only knows shared links. It exists because the page for sharing of Immich needs its whole API in public. Users report [high load on a Raspberry Pi](https://github.com/alangrainger/immich-public-proxy/issues/123).

## Places for a gallery host

Calculated for 20 galleries with 100 photos of 1 MB (2 GB), and with 15 MB more per photo in full size (32 GB), for 50 visitors a month.

| Provider | 2 GB | 32 GB | Notes |
| --- | --- | --- | --- |
| [Hetzner](https://www.hetzner.com/cloud/regular-performance/) server, 1 GB of memory | 5.49 € | about 10 to 12 € | Without VAT. Germany or Finland. Runs the container |
| [Fly.io](https://docs.fly.io/about/pricing) | about $3 | about $8 | US company, one volume on one machine. Runs the container |
| [Bunny](https://bunny.net/pricing/) | $1 | $1 | Slovenia. Its database is a preview, and its scripts depend on Deno |
| [Cloudflare](https://developers.cloudflare.com/r2/pricing/) R2 and Workers | $0 | about $0.40, and $5 if the paid plan is needed | US company. R2 rises from $0.015 to $0.0185 per GB on 1 January 2027. No Argon2 |

- **Storage alone is not enough.** Presigned links end after 7 days at most, know no password, cannot be taken back one by one and accept no comments. Something has to check each request.
- Hetzner's cheapest line was not available, so "a server for 4 €" was not found there.
- Full size makes up 94 % of the storage.

## Other products

| | Choose | Comments | Marks on a photo | Way back |
| --- | --- | --- | --- | --- |
| [Pixieset](https://help.pixieset.com/hc/en-us/articles/115003733131) | Lists per email | A note per favourite | – | CSV, file names |
| [Pic-Time](https://help.pic-time.com/en/articles/16191349-how-do-i-request-a-client-selection-in-pic-time-2-0) | With number and deadline | Both sides | Point | CSV, plug-in |
| [picdrop](https://picdrop.com/web/faq/using-picdrop) | Colours and saved selections | Per photo | Drawing, not on phones | File names |
| [Picflow](https://help.picflow.com/en/articles/5505195-review-feedback-options) | Hearts and states | Threads with "resolved" | Circle, rectangle, free line | Plug-in |
| [Frame.io](https://help.frame.io/en/articles/9105251-commenting-on-your-media) | – | Threads | Arrow, line, box, free line | Versions |
| [Capture One Live](https://support.captureone.com/hc/en-us/articles/4406763230481) | Stars and colours | Per photo | – | Directly into the program |

What follows from it:

1. **Expected everywhere:** no account, password, end, favourites with "finished", a note per photo, ZIP, a list of file names.
2. **Only in special tools:** marks, a wished number, threads that can be closed, versions.
3. **Shared marks are a known mistake.** In picdrop and Capture One, the last visitor overwrites the others.
4. **Forced accounts annoy most.** The [wish at Adobe](https://community.adobe.com/t5/lightroom-classic-ideas/p-client-commenting-rating-and-liking-collections-without-adobe-id/idc-p/15505791) to comment without one is open since 2015.
5. **Arciva has an advantage:** gallery and editing are one program. Others match file names. Here the mark can lie on the photo while it is retouched.
6. Immich, PhotoPrism, Lychee, Piwigo, Nextcloud and Ente show a live album. None of them was found to keep shared photos on a host of its own.

Ente can encrypt so that its server sees nothing, with the key behind the `#` of the link. Then the server can make no ZIP and no preview. For own Arciva hosts the gain is small, because the page that decrypts comes from the same host.

## Links, cookies, frames

- [Capability URLs](https://www.w3.org/TR/capability-urls/), a draft of the W3C from 2014: links should end, use HTTPS, contain no foreign scripts, and a `GET` should change nothing.
- [Partitioned cookies](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies/Partitioned_cookies) work in all current browsers since December 2025, according to MDN. Older devices do not have them. The embedded view needs no cookies, so nothing depends on this.

## Law

| What | State |
| --- | --- |
| [§ 5 DDG](https://www.gesetze-im-internet.de/ddg/__5.html), [§ 25 TDDDG](https://www.gesetze-im-internet.de/ttdsg/__25.html) | Read |
| Digital Services Act, Art. 6, 15, 16, 18, 19 | Read in a [reproduction](https://www.springlex.eu/en/packages/dsa/dsa-regulation/article-16/). The exception for small companies does not cover Art. 16 |
| Data Privacy Framework, appeal C-703/25 P | From search results: [Microsoft was admitted](https://www.dataguidance.com/news/eu-cjeu-admits-microsoft-intervener-appeal-concerning) to the case in June 2026, no judgment found |
| GDPR, Art. 28 | Not read again, general knowledge |

## Not checked

- Nothing was tried with a provider. Memory, speed of a ZIP and Argon2 on a small server are not measured.
- The planned separate research on security and law did not finish. The section above replaces it only in part.
- Prices of Pixieset and others, slideshows and own domains of most products.
- Nobody else has examined this concept yet.
