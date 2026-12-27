# Gallery host

A small server of its own that shows galleries to clients on the internet. Your Arciva stays at home: it always calls the gallery host, and is never reached from there.

The gallery host has copies of the shared photos without place and camera data, and what visitors write. It has no originals, no file names, no accounts and nothing that opens your Arciva. What visitors and owners can do is in the [user guide](user-guide/exporting.md#share-a-gallery).

## On Fly.io, set up by Arciva

Costs in December 2026, after the [prices of Fly.io](https://fly.io/docs/about/pricing/): $0.15 a month for the volume of 1 GB, about $2.50 if the machine never sleeps, and $0.02 for each GB that visitors load. It sleeps while nobody looks.

1. Create an account at [fly.io](https://fly.io) with a second factor, and add credit or a way to pay. Whoever has the account has the gallery host.
2. Create a token under [Access Tokens](https://fly.io/user/personal_access_tokens), and copy it. For an application that exists already, a token for this application alone is enough and safer: in the dashboard under **Tokens** of the application, or `fly tokens create deploy -a my-gallery -x 1h`.
3. In Arciva, open **Settings → Sharing**. Paste the token, choose a name for the address, and choose **Connect with Fly.io**. This is only possible for the owner of the server, and takes a few minutes.
4. Delete the token at Fly.io. Arciva does not keep it.

Arciva creates one application with an address, a volume of 1 GB and one small machine in Frankfurt. The image is the one of your version of Arciva.

> **The images of Arciva are currently private,** and Fly.io cannot load them. Until that changes, [publish your own build](#publish-your-own-build) first, and then connect it as described here.

**Update or connect again:** choose this button under **Settings → Sharing**, and do the same with a token and the same name. Galleries and feedback stay. The gallery host gets a new key, so another Arciva that uses it has to be connected again as well.

**Other applications in the same organisation** of Fly.io can reach the machine without its proxy and invent addresses of visitors. This only weakens the limit for wrong passwords. If you run applications there that you do not trust, use another organisation.

## On another server

Run the image `ghcr.io/jome92/arciva:gallery-host-VERSION` behind a proxy with HTTPS that does not log the addresses, because they contain the links.

1. Make a key, and its fingerprint for the gallery host:

   ```bash
   KEY=$(openssl rand -hex 32); echo "$KEY"
   printf %s "$KEY" | sha256sum
   ```

2. Start the container with the fingerprint:

   ```bash
   docker run -d --name gallery-host --restart unless-stopped --memory 256m \
     -p 127.0.0.1:8000:8000 -v galleries:/data \
     -e GALLERY_KEY_SHA256=FINGERPRINT ghcr.io/jome92/arciva:gallery-host-VERSION
   ```

3. In Arciva, under **Settings → Sharing → Another server**, enter the address and the key.

## Take everything offline

**Settings → Sharing → Disconnect** deletes all galleries on the gallery host. If it does not answer, **Forget the connection anyway** appears. The galleries then stay public until you delete the application. The server at Fly.io stays, and costs, until you delete the application there: in the dashboard, or with `fly apps destroy NAME`.

If somebody else has got into the gallery host, do not trust it to delete anything. Destroy the application.

A gallery that ends is closed by the gallery host itself, also while your Arciva is off. If it hears nothing from Arciva for 90 days, it deletes everything.

## Settings

Arciva sets those that Fly.io needs.

| Variable | Default | Meaning |
| --- | --- | --- |
| `GALLERY_KEY_SHA256` | – | SHA-256 of the key with which Arciva publishes. Without it, nobody can publish |
| `GALLERY_DATA` | `/data` | Folder with galleries and feedback |
| `GALLERY_PAGES` | `/app/pages` | Folder with the built pages |
| `GALLERY_ADDRESS_HEADER` | – | Header in which the proxy names the visitor, such as `Fly-Client-IP`. **Only** if nobody can go around the proxy. Without it, visitors behind a proxy share one limit for wrong passwords |
| `GALLERY_GB_A_DAY` | `2` | After so much traffic, all galleries are closed until midnight (UTC) |
| `PORT` | `8000` | |

The container starts as root to take over a new volume, and gives up all rights before it listens.

## Publish your own build

> **Before you deploy:** `fly deploy` takes the key away from the gallery host, each time. Visitors still see the galleries, but Arciva cannot publish, change or **delete** anything there, and gets no feedback. So connect it again right afterwards: **Settings → Sharing → Update or connect again**, with the same name. Have a token ready. Galleries and feedback stay.

[`deploy/fly.gallery-host.toml`](../deploy/fly.gallery-host.toml) has the same settings, for [flyctl](https://fly.io/docs/flyctl/install/). The name has to be free at Fly.io:

```bash
pnpm --filter ./frontend build:gallery
fly apps create my-gallery --org personal   # only the first time
fly deploy . -c deploy/fly.gallery-host.toml -a my-gallery --ha=false
```

`--ha=false` matters: two machines would have two volumes with different galleries. Now connect it under **Settings → Sharing** with its name, also after an update. If Fly.io cannot load the image of your version, Arciva keeps the one that runs.
