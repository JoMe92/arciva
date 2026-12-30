# Gallery host

A small server of its own that shows galleries to clients on the internet. Your Arciva stays at home: it always calls the gallery host, and is never reached from there.

The gallery host has copies of the shared photos without place and camera data, and what visitors write. It has no originals, no file names, no accounts and nothing that opens your Arciva. What visitors and owners can do is in the [user guide](user-guide/exporting.md#share-a-gallery).

## On Fly.io, set up by Arciva

Costs in December 2026, after the [prices of Fly.io](https://fly.io/docs/about/pricing/): $0.15 a month for the volume of 1 GB, about $2.50 if the machine never sleeps, and $0.02 for each GB that visitors load. It sleeps while nobody looks.

1. Create an account at [fly.io](https://fly.io) with a second factor, and add credit or a way to pay. Whoever has the account has the gallery host.
2. In Arciva, open **Settings → Sharing**, and choose **Set up a new gallery host**. This is only possible for the owner of the server. Arciva first checks whether Fly.io can load the image, and says so if not.
3. Create a [token for your organisation](https://fly.io/docs/security/tokens/). It is safer than a personal one, because it is only for one organisation and one hour. With [flyctl](https://fly.io/docs/flyctl/install/):

   ```bash
   fly tokens create org --org personal --name arciva --expiry 1h
   ```

   Without a terminal: in the dashboard, choose the organisation and then **Tokens**.
4. Paste **all** of the token, with the word `FlyV1` at the beginning. Choose a name for the address, and **Connect with Fly.io**. This takes a few minutes.
5. Delete the token at Fly.io, if it is still valid. Arciva does not keep it.

Arciva creates one application with an address, a volume of 1 GB and one small machine in Frankfurt. The image is `ghcr.io/jome92/arciva-gallery-host` in your version of Arciva.

> **This image is currently not public,** and Fly.io cannot load it. Until that changes, Arciva says so instead of asking for a token. You can [publish your own build](#publish-your-own-build) first, and then connect it.

### You have a gallery host already

Choose **I have a gallery host already**, or **Update or connect again** if it is connected. A token for this application alone is enough:

```bash
fly tokens create deploy --app my-gallery --expiry 1h
```

Without a terminal: in the dashboard, under **Tokens** of the application. Arciva creates nothing here: if there is no gallery host with this name, it says so. Galleries and feedback stay. If Fly.io cannot load the image of your version, the gallery host keeps the one it has. It gets a new key, so another Arciva that uses it has to be connected again as well.

### Fly.io demands single sign-on

Fly.io gives you no personal token as soon as one organisation of your account demands single sign-on. The tokens above are not personal ones. If Fly.io refuses them as well, check with which account you are logged in, for example with `fly auth whoami`, or use an account for the galleries that does not belong to that organisation.

### What Arciva says about a token

| Message | Reason |
| --- | --- |
| Fly.io does not accept this token | It was not copied as a whole, or has expired |
| This name is taken | The token works, but the name belongs to somebody else |
| This token may not set up anything in your organisation | It is for one application, or for another organisation |
| Your token does not reach an application with this name | The name is wrong, or the token is for something else |

## Storage and downloads

A gallery to choose from is small: 100 photos need about 130 MB. Finished photos in full size are not: about 60 fit into 1 GB. Before a gallery is made, Arciva says about how much it needs, and warns if it does not fit or if downloads would soon pause.

**Settings → Sharing → Storage and downloads** shows what is free. There, the owner of the server can change two things. Both can cost more:

- **Enlarge storage** at Fly.io, up to 100 GB. It costs $0.15 a month for each GB, so $1.50 for 10 GB, and **can never be made smaller again**. Arciva asks for a token as above, and for a yes to the price.
- **Limit for one day**, at first 2 GB. After it, downloads pause until midnight (UTC), and visitors can still look, choose and comment. If they load 2 GB every day, this costs about $1.20 a month.

So that a stranger with a link cannot run up any bill, looking ends as well when 10 GB more than the limit were loaded on one day. Then all galleries are closed until midnight (UTC).

A gallery host of version 0.54.0 or older knows none of this, and closes all galleries at the limit. Update it as described above.

**Other applications in the same organisation** of Fly.io can reach the machine without its proxy and invent addresses of visitors. This only weakens the limit for wrong passwords. If you run applications there that you do not trust, use another organisation.

## On another server

Run the image `ghcr.io/jome92/arciva-gallery-host:VERSION` behind a proxy with HTTPS that does not log the addresses, because they contain the links.

1. Make a key, and its fingerprint for the gallery host:

   ```bash
   KEY=$(openssl rand -hex 32); echo "$KEY"
   printf %s "$KEY" | sha256sum
   ```

2. Start the container with the fingerprint:

   ```bash
   docker run -d --name gallery-host --restart unless-stopped --memory 256m \
     -p 127.0.0.1:8000:8000 -v galleries:/data \
     -e GALLERY_KEY_SHA256=FINGERPRINT ghcr.io/jome92/arciva-gallery-host:VERSION
   ```

3. In Arciva, under **Settings → Sharing → Another server**, enter the address and the key.

Up to version 0.54.0, the image was `ghcr.io/jome92/arciva:gallery-host-VERSION`. Newer versions are only in the new package.

## Take everything offline

Arciva checks for feedback about every 30 minutes in the background and more often during a review. **Refresh feedback** waits for the host. The last successful check and the last accepted answers remain available if the connection fails. After an outage, use the button again.

Update both Arciva and the gallery host so the browser can detect a photo replaced while a visitor was looking at it. Earlier ratings without a known photo version are still shown. The feedback version counts changes to a gallery independently of photo versions.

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
| `GALLERY_GB_A_DAY` | `2` | After so much traffic, [downloads pause](#storage-and-downloads) until midnight (UTC). Counts until another limit is set in Arciva |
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
