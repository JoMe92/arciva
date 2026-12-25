# A server on the internet

How to run Arciva at a public address, on a rented server such as one of Hetzner, or on Fly.io. If only your own devices need Arciva, [Tailscale](installation.md#use-it-from-a-phone-or-another-computer) is safer, because nothing is open to the internet.

> Arciva is made for you and people you know. Do not offer accounts to everybody. Nobody independent has examined its security.

Both ways below give you:

- HTTPS for everything, and nothing else that can be reached,
- an answer only under the name of your server (`ALLOWED_HOSTS`),
- limits for wrong passwords that count for each visitor,
- accounts that can do nothing before they have a [second factor](self-hosting.md#second-factor) (`REQUIRE_SECOND_FACTOR`).

## Hetzner, or another rented server

You need a server with at least 8 GB of memory, a name such as `photos.example.com` whose A record points to it, and Docker.

### 1. Close the server

1. **Firewall:** in the console of Hetzner, create a firewall for the server that only lets in TCP 80, TCP and UDP 443, and TCP 22 for SSH, if possible only from your own address. Use the firewall of the provider: Docker opens its ports past `ufw`.
2. **SSH:** log in with a key and not with a password. In `/etc/ssh/sshd_config.d/10-keys.conf`:

   ```text
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   PermitRootLogin prohibit-password
   ```

   Run `sudo systemctl reload ssh`, and try a second login before you close the first one.
3. **Updates:** `sudo apt install unattended-upgrades` and `sudo dpkg-reconfigure unattended-upgrades`.

### 2. Start Arciva

Get the files and the image as in the [installation](installation.md). Then fill in `deploy/.env.arciva`:

```bash
ARCIVA_DOMAIN=photos.example.com
SECRET_KEY=                         # openssl rand -hex 32
POSTGRES_PASSWORD=                  # openssl rand -hex 24
DATABASE_URL=postgresql+asyncpg://arciva:PASSWORD@postgres:5432/arciva
```

Only you may read this file: `chmod 600 deploy/.env.arciva`. Leave `APP_BIND` alone. Add the file for public servers to the short command and start:

```bash
alias arciva='docker compose -f deploy/docker-compose.arciva.yml -f deploy/docker-compose.public.yml --env-file deploy/.env.arciva'
arciva up -d --no-build
arciva logs app | grep -i "setup code"
```

Open `https://photos.example.com`, create the first account with this code, and set up the second factor. Caddy gets the certificate itself.

If your name also has an AAAA record, visitors with IPv6 may share one limit for wrong passwords, because Docker hides their address. Without an AAAA record, this does not happen.

### 3. Behind Cloudflare or another service

If visitors reach your server through a service such as Cloudflare, Caddy sees only the addresses of the service. Then all of its visitors share limits. Let only the service reach ports 80 and 443. After that, set `CLIENT_ADDRESS_HEADER` to the header in which it names the visitor. If others can go around it, they can write into this header what they like. Such a service can also read all photos and passwords on their way.

## Fly.io

[`deploy/fly.toml`](../deploy/fly.toml) runs one machine with one volume, SQLite and no separate queue. We have tried these settings in a virtual machine, but not on Fly.io yet, so go through the [check](#check-it) below.

Keep the 4 GB of memory if Arciva should recognise people and things. With 2 GB, there is hardly any left, and the server can be ended in the middle of an import. Without recognition, or with a [helper](helpers.md) that does it, 2 GB are enough for a few photos at once.

1. Install [flyctl](https://fly.io/docs/flyctl/install/) and log in. Copy `deploy/fly.toml` to `fly.local.toml`, and replace `my-arciva` in both places.
2. Create the application and its secrets. Never write secrets into the file.

   ```bash
   fly apps create my-arciva
   fly secrets set --stage -a my-arciva SECRET_KEY="$(openssl rand -hex 32)" SETUP_CODE="$(openssl rand -hex 16)"
   ```

   Fly.io does not show secrets again. Write the setup code down before, or read it with `fly ssh console -a my-arciva -C "printenv SETUP_CODE"`. Keep `SECRET_KEY` with your backups.
3. Build and start it in the repository folder. The token needs the right `read:packages`.

   ```bash
   fly deploy . --config fly.local.toml --dockerfile Dockerfile --ha=false --build-secret github_token="$(gh auth token)"
   ```

4. Open `https://my-arciva.fly.dev`, create the first account, and set up the second factor.

**Never run two machines** (`fly scale count 1`). The limits for wrong passwords are in the memory of one machine, and each machine would have a volume and a database of its own.

Other applications in the same organisation reach the machine through the private network of Fly.io, and can write any address into `Fly-Client-IP`. Give Arciva an organisation of its own if you do not trust them.

## Check it

From another computer, with the name of your server:

```bash
curl -sI http://photos.example.com | head -1          # 301, 302 or 308: goes to https
curl -sI https://photos.example.com | grep -i strict-transport-security
curl -s -o /dev/null -w '%{http_code}\n' https://photos.example.com/v1/projects    # 401
curl -s -o /dev/null -w '%{http_code}\n' https://photos.example.com/docs -H 'Accept: application/json'   # 404
nc -zv -w 3 photos.example.com 8000                    # must fail, also 5432 and 6379
```

Then check that visitors cannot invent an address:

```bash
curl -s https://photos.example.com/auth/login -H 'Content-Type: application/json' \
  -H 'X-Forwarded-For: 198.51.100.1' -H 'Fly-Client-IP: 198.51.100.1' \
  -d '{"email":"YOUR EMAIL","password":"a wrong password"}'
```

**Settings → Account → Recent activity** has to show your real address for this attempt, and neither `198.51.100.1` nor an address of the proxy.

At last, import a RAW photo. Then look whether the programs that read it are locked in. This has to find nothing:

```bash
arciva logs app worker | grep -i "this system cannot"
```

On Fly.io, use `fly logs -a my-arciva --no-tail`. If there is such a line, a prepared photo could reach more than it should. Then only give accounts to people whose photos you trust, and [tell us](../SECURITY.md) which system it is.

## Afterwards

- **Originals:** they can live on a NAS at home, see [Originals at home, Arciva somewhere else](home-storage.md).
- **Backups outside of this server:** a volume or a snapshot at the same provider is not enough. See [Backup](self-hosting.md#backup), encrypt them, and try a restore once.
- **Updates:** turn on **Settings → Updates** to hear of new versions. They also bring fixes for the libraries that read photos, so install them soon.
- **Fixed packages:** if a package in the image of the newest version gets a serious hole, this version is built again. Set `ARCIVA_IMAGE` in `deploy/.env.arciva` to `ghcr.io/jome92/arciva:` with the number of your version, and add this line with `crontab -e`:

  ```text
  30 5 * * * cd /home/YOU/arciva && docker compose -f deploy/docker-compose.arciva.yml -f deploy/docker-compose.public.yml --env-file deploy/.env.arciva up -d --no-build --pull always --quiet-pull
  ```

  Every night, it gets such builds and fixed versions of Caddy, PostgreSQL and Redis, and restarts what is new. A new version of Arciva only comes when you change the number. If you build the image yourself, build it again with `--no-cache` from time to time.
- **People who do not know each other:** set `MAX_STORAGE_GB_PER_ACCOUNT` and `MAX_REQUESTS_PER_MINUTE`.
- **Activity of all accounts:** look at it from time to time.
- **The provider** can read the disk and the memory of the server. If that is not acceptable, run Arciva at home.
