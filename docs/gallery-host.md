# Gallery host

A small server of its own that shows [galleries for clients](../openspec/changes/client-galleries/proposal.md) on the internet. Your Arciva stays at home and is never reached from there.

**Not finished:** Arciva cannot publish to it yet. For now it only shows galleries that somebody has put there by hand.

## On Fly.io

[`deploy/fly.gallery-host.toml`](../deploy/fly.gallery-host.toml) runs one small machine in Frankfurt with a volume of 1 GB. It sleeps while nobody looks. Costs in December 2026, after the [prices of Fly.io](https://fly.io/docs/about/pricing/): $0.15 a month for the volume, about $2.50 if the machine never sleeps, and $0.02 for each GB that visitors load.

1. Install [flyctl](https://fly.io/docs/flyctl/install/) and log in, with a second factor for the account. Whoever has the account has the gallery host.
2. Give it an organisation of its own: `fly orgs create Arciva`. Other applications in the same one could invent addresses of visitors. Add a way to pay for this organisation in the dashboard, otherwise no machine starts.
3. Build the pages and publish them, with a name of your own:

   ```bash
   pnpm --filter ./frontend build:gallery
   fly apps create my-gallery --org arciva
   fly deploy . -c deploy/fly.gallery-host.toml -a my-gallery --ha=false
   ```

`--ha=false` matters: two machines would have two volumes with different galleries.

To take everything offline at once: `fly machine stop` is not enough, as the next visitor starts it again. Use `fly scale count 0 -a my-gallery`. The volume stays, and costs, until `fly volumes destroy`.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `GALLERY_DATA` | `/data` | Folder with galleries and feedback |
| `GALLERY_PAGES` | `/app/pages` | Folder with the built pages |
| `GALLERY_ADDRESS_HEADER` | – | Header in which the proxy names the visitor, such as `Fly-Client-IP`. **Only** if nobody can go around the proxy. Without it, visitors behind a proxy share one limit for wrong passwords |
| `GALLERY_GB_A_DAY` | `2` | After so much traffic, all galleries are closed until midnight (UTC) |
| `PORT` | `8000` | |

The container starts as root to take over a new volume, and gives up all rights before it listens.
