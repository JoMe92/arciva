# Desktop application

Arciva as one program, for one computer or a small server. It needs no Docker and no database, and brings everything along.

| System | Package | Needs |
| :--- | :--- | :--- |
| Windows 10/11, x64 | `arciva-windows-x64-setup.exe` | WebView2, which is part of Windows 11 |
| macOS 14 or newer, Apple silicon | `arciva-macos-arm64.zip` | – |
| Linux, x64 | `arciva-linux-x64.tar.gz` | glibc 2.39 (Ubuntu 24.04, Debian 13), Perl |
| Linux, ARM64, also Raspberry Pi | `arciva-linux-arm64.tar.gz` | The same |

Download the package from the [latest release](https://github.com/JoMe92/arciva/releases/latest), under **Assets**. Releases up to 0.47.0 have none.

- [Windows](#windows)
- [macOS](#macos)
- [Linux](#linux)
- [Raspberry Pi and computers without a screen](#without-a-screen)
- [WSL](#wsl)
- [First start](#first-start)
- [Phone and other devices](#phone-and-other-devices)
- [Update and remove](#update-and-remove)

The packages are not signed yet. That is why Windows and macOS warn at the first start. Only continue if you downloaded the package from the page above.

## Windows

1. Run `arciva-windows-x64-setup.exe`. It needs no administrator.
2. If Windows shows **Windows protected your PC**, choose **More info**, then **Run anyway**.
3. Follow the steps. Arciva is then in the start menu.

On Windows 10, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if no window appears.

## macOS

1. Open the ZIP file and move **Arciva** to **Applications**.
2. Open it. macOS refuses the first time.
3. Open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**. On macOS 14 you can also right-click the application and choose **Open**.

Macs with an Intel processor are not supported. Use [Docker](installation.md) there.

## Linux

```bash
tar -xzf arciva-linux-x64.tar.gz
cd arciva
./arciva          # opens the window
./arciva menu     # adds Arciva to the menu
```

Run `./arciva menu` again after moving the folder. If the computer cannot show the window, Arciva opens in your browser.

## First start

1. Create your account. It exists only on this computer.
2. [Create a project and import photos](user-guide/README.md#your-first-ten-minutes).
3. If you like, [set up the AI](ai-setup.md).

## Phone and other devices

Turn on **Settings → Phone and other devices** and open the address shown there on the
phone. It is the same library, so changes on one side are there on the other. This works
while Arciva is open.

![The section Phone and other devices in the settings](user-guide/images/desktop-network.webp "The address differs for each network.")

If Windows asks about the firewall, allow access in private networks.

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

On Windows, run this in PowerShell: `& "$env:LOCALAPPDATA\Programs\Arciva\arciva-server.exe" serve`. Whoever opens a new server first creates the first account.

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

## Update and remove

| System | Update | Remove |
| :--- | :--- | :--- |
| Windows | Run the new setup file | **Settings → Apps** in Windows |
| macOS | Replace the application | Move it to the trash |
| Linux | Close Arciva, delete the old program folder and unpack the new package in its place | Delete the program folder and `~/.local/share/applications/arciva.desktop` |

Your photos are in the [data folder](#data), not in the program folder. They stay in both cases. Make a backup before an update.

To build the packages yourself, see [Development setup](backend/dev-guide.md#build-the-desktop-application).
