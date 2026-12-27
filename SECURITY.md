# Security

## Report a problem

Please do not open a public issue for something that others could misuse. Use **Security → Report a vulnerability** on GitHub if it is offered there. Otherwise open an issue that only asks for a private contact, without details.

Fixes go into the latest version. Older ones get none, so keep your server [up to date](docs/self-hosting.md).

Every release comes with a list of all packages in it (SBOM, as CycloneDX and SPDX). A workflow [checks them for known vulnerabilities](docs/contributing/conventions.md#sbom-and-vulnerabilities).

## What Arciva protects

- **Photos of an account:** nobody else gets them, except for visitors of a gallery that the user shared. Whoever runs the server can open the files on its disk. A [gallery host](docs/gallery-host.md) only has copies of the photos in its galleries, and whoever runs it can open these.
- **The server:** files, catalogs, backups and edits of users can be prepared. They may lead to an error, but not to code that runs, to files of others, or to the end of the server. Native libraries and ExifTool read photos in [processes of their own](docs/architecture/adrs/ADR-0011-isolated-decoding.md), which serve one account each and find no other files.
- **The login:** see [Accounts and passwords](docs/self-hosting.md#accounts-and-passwords).

## What it does not protect

- **Without HTTPS**, others in the same network can read passwords and photos on their way. The app for phones and the desktop application notice when another device takes the place of the server, but not when somebody listens or passes everything on. Use HTTPS or Tailscale.
- **On macOS, and in the desktop application for Linux**, ExifTool can open all files of the user who runs Arciva. If others can upload photos to your server, run it on Linux.
- **Against whoever controls the computer** on which Arciva runs, or the account of the user on it.
