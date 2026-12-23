# Desktop application

Arciva as one program, without Docker, Postgres and Redis. It keeps its data in SQLite and
does the work of the worker itself.

| System | Needs |
| :--- | :--- |
| Windows 10/11, x64 | WebView2, which is part of Windows 11 |
| Linux, x64 and ARM64 | glibc 2.39 (Ubuntu 24.04, Debian 13), Perl |
| macOS 14, Apple silicon | – |

Download the package for your system from the [latest release](https://github.com/JoMe92/arciva/releases/latest).
Releases up to 0.47.0 have none. On Windows, run `arciva-windows-x64-setup.exe`, which needs no administrator. Elsewhere, unpack the
package and start `arciva` or `Arciva.app`. They are not signed yet, so Windows and
macOS warn at the first start.

On Linux, `./arciva menu` adds Arciva to the menu. Run it again after moving the folder.

## Phone and other devices

Turn on **Settings → Phone and other devices** and open the address shown there on the
phone. It is the same library, so changes on one side are there on the other. This works
while Arciva is open.

On an iPhone, **Share → Add to Home Screen** in Safari makes it look like an application.

## Without a screen

```bash
./arciva serve              # http://<address of the computer>:8000
./arciva serve --port 9000 --data-dir /srv/arciva
```

To start it together with a Raspberry Pi or another Linux computer, unpack the package in
your home folder and save this as `~/.config/systemd/user/arciva.service`:

```ini
[Unit]
Description=Arciva

[Service]
ExecStart=%h/arciva/arciva serve
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user enable --now arciva
loginctl enable-linger      # also runs while nobody is logged in
```

On Windows, use `arciva-server.exe serve`. Whoever opens a new server first creates the first account.

## WSL

Use the Linux package inside WSL 2 and `./arciva serve`, then open <http://localhost:8000> in Windows. `./arciva` opens a window through WSLg if
`sudo apt install libegl1 libnss3 libxkbcommon-x11-0 libxcb-cursor0 libasound2t64` has been run.

Other devices reach it only with [mirrored networking](https://learn.microsoft.com/windows/wsl/networking#mirrored-mode-networking).
Keep the data inside the file system of WSL: SQLite is slow and unreliable below `/mnt/c`.

## Data

| System | Folder |
| :--- | :--- |
| Windows | `%LOCALAPPDATA%\Arciva` |
| Linux | `~/.local/share/arciva` |
| macOS | `~/Library/Application Support/Arciva` |

`media/originals` has the photos, `db` the database. Copy the whole folder for a backup, while
Arciva is closed.

## Build it

```bash
pnpm --filter ./frontend build
pip install -r backend/requirements.txt -r packaging/requirements.txt ./native
python packaging/fetch_tools.py
pyinstaller --noconfirm packaging/arciva.spec   # dist/arciva
python -m backend.desktop                       # or run it from the source
```

PyInstaller builds only for the system it runs on. The workflow uses one computer for each.
