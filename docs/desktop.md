# Desktop application

Arciva as one program, for one computer or a small server. It needs no Docker and no database, and brings everything along.

| System | Package | Needs |
| :--- | :--- | :--- |
| Windows 10/11, x64 | `arciva-windows-x64-setup.exe` | WebView2, which is part of Windows 11 |
| macOS 14 or newer, Apple silicon | [Only up to v0.51.1](#macos) | – |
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

The packages have no certificate of Microsoft or Apple yet. That is why Windows and macOS warn at the first start, and cannot say who made the program. Only continue if you downloaded the package from the page above, and [check it](#check-the-package) to be sure.

### Check the package

GitHub signs each package when it builds it. The signature proves that the file was built from the source code of this repository, and that nobody changed it afterwards. To check it, you need the [GitHub CLI](https://cli.github.com/) and a free account at GitHub.

On Windows, open **PowerShell** and enter:

```powershell
winget install --id GitHub.cli     # once, then open PowerShell again
gh auth login                      # once
cd ~\Downloads
gh attestation verify arciva-windows-x64-setup.exe --repo JoMe92/arciva
```

**Verification succeeded!** means that the package is genuine. After any other answer, such as `HTTP 404: Not Found`, do not start the file: delete it, and download it again from the [release](https://github.com/JoMe92/arciva/releases/latest). On macOS and Linux, use the last command with the name of your package.

Without the GitHub CLI, compare the checksum of the file with the one in `SHA256SUMS` on the page of the release. This finds damaged downloads, but does not prove where the file comes from:

| System | Command |
| :--- | :--- |
| Windows (PowerShell) | `Get-FileHash arciva-windows-x64-setup.exe` |
| macOS | `shasum -a 256 arciva-macos-arm64.zip` |
| Linux | `sha256sum --check --ignore-missing SHA256SUMS` |

The app for Android has a checksum file of its own, see [Install the app](user-guide/phone.md#install-the-app).

## Windows

1. Run `arciva-windows-x64-setup.exe`. It needs no administrator.
2. If Windows shows **Windows protected your PC**, [check the package](#check-the-package). Then choose **More info** and **Run anyway**.
3. Follow the steps. Arciva is then in the start menu.

On Windows 10, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) if no window appears.

## macOS

**Newer releases have no package for macOS at the moment**, because there is no Mac to try it on. The last one is `arciva-macos-arm64.zip` in [v0.51.1](https://github.com/JoMe92/arciva/releases/tag/v0.51.1). It gets no corrections, also none for security. For the current version on a Mac, use [Docker](installation.md), or open Arciva on another computer in the browser.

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

The first request you send in the chat loads the assistant's tools. You can already browse photos while they load.

If you close Arciva during an import, it resumes preparing the photos it received when you open it again. It reads the waiting list in small groups. A task you ask for, such as merging photos, can start as soon as a worker is free.

## Import a folder

**Import → A whole folder** opens the dialog of your system. Choose the folder, and Arciva lists the photos in it and in all folders below. No browser asks for anything in between, and nothing is imported before you say so. Links to other places inside the folder are left out.

If you start Arciva a second time while it runs, the second window works like a browser: there it asks whether the page may view the files. So does Arciva in your browser on the same computer.

## Phone and other devices

Choose in **Settings → Phone and other devices** who can open Arciva, and open the address shown
there on the phone. It is the same library, so changes on one side are there on the other. This
works while Arciva is open.

- **Only this computer:** nobody else can open Arciva. This is the setting at first.
- **My devices with Tailscale**, which we recommend: install [Tailscale](https://tailscale.com/download) on the
  computer and on the phone, and sign in to the same account. The connection is encrypted, and
  it also works when you travel.
- **This home network:** needs no further program, but others in this network can read your password
  and photos on the way. Only choose it where you trust everybody. In another network, such as
  in a hotel, Arciva stays closed.

If **This home network** is selected but no address appears, reconnect to your home network.
Choose **Allow access on this network** only if you trust everyone on the current network.

![The section Phone and other devices in the settings](user-guide/images/desktop-network.webp "The address differs for each network.")

If Windows asks about the firewall, allow access in private networks.

For Android, there is an [app](user-guide/phone.md#app-for-android). On an iPhone, **Share → Add to Home Screen** in Safari makes Arciva look like an application.

## Help another Arciva

If your library is on a small server, this computer can develop the photos for it, see [Several computers](helpers.md).

## Without a screen

```bash
./arciva serve              # http://localhost:8000
./arciva serve --port 9000 --data-dir /srv/arciva
```

Only this computer can open it at first. For the phone and other computers, let [Tailscale](https://tailscale.com/download)
bring it to your own devices, encrypted:

```bash
sudo tailscale serve --bg 8000
tailscale serve status      # shows the address
```

`./arciva serve --host 0.0.0.0` opens it to the whole network **without encryption**.

The first account needs a setup code, which `arciva serve` prints at its start. With the service
below, find it with `journalctl --user -u arciva | grep "Setup code"`.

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

On Windows, run this in PowerShell: `& "$env:LOCALAPPDATA\Programs\Arciva\arciva-server.exe" serve`.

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
Arciva is closed. The folder is not encrypted: see how to [encrypt the disk](self-hosting.md#encrypt-the-disk) and
your [backups](self-hosting.md#backup).

### Folders that others can open

A computer can have several accounts. Arciva closes the folders that it creates, so that only you, the system and administrators can open them. On Windows, a folder that was there before may let all accounts in, above all on a second drive. Arciva then says **Other people of this computer can open your photos**, but does not change it, as you may share the folder on purpose.

To close it, open PowerShell, and put your folder in place of `D:\Arciva`:

```powershell
icacls "D:\Arciva" /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F"
```

The two numbers are the system and the administrators. `icacls "D:\Arciva"` shows the result.

### Database on a faster disk

If the photos are on a hard disk, large projects open slowly, because SQLite reads thousands of small
pieces from all over its file. Keep the database on an SSD of the same computer then:

1. Open **Settings → Place of the database**, and enter a folder on the SSD, such as `C:\ArcivaDatabase`.
2. Close Arciva and start it again. It moves the database first, which takes a moment for a large library.

If it did not work, Arciva goes on with the old place, and the settings say why.

Without a window, close Arciva and run:

| System | Command |
| :--- | :--- |
| Windows (PowerShell) | `& "$env:LOCALAPPDATA\Programs\Arciva\arciva-server.exe" database --move-to C:\ArcivaDatabase` |
| macOS | `/Applications/Arciva.app/Contents/MacOS/arciva database --move-to ~/ArcivaDatabase` |
| Linux | `./arciva database --move-to ~/arciva-database` |

If you start Arciva with `--data-dir`, add the same `--data-dir` here. Arciva checks the copy and uses it
from then on, also in the window. The old file stays as `db/arciva-before-move.db`, and you can
delete it when everything works. `arciva database` shows where the database is.

- **No network drives:** SQLite can lose data there. For the photos, a network drive is fine, see
  [Originals on a NAS or another drive](network-storage.md).
- **Backup:** the data folder no longer has the database. Copy both folders.
- **The disk is gone:** Arciva does not start until it is back. If it is lost, run
  `arciva database --forget`, and then `arciva restore`.

Arciva also makes a [backup of the database](backup.md) every day. `arciva restore` brings it back, on Windows `arciva-server.exe restore`.

## Update and remove

1. As the owner, allow Arciva to look for new versions. You can also turn this on in **Settings → Server → Updates**. Arciva checks when you open it and while it stays open. It keeps the result for a day, even across restarts. **Check now** asks GitHub again.
2. If the startup check finds a new package, the first window offers **Install** right away. If you miss the short notice, the next page shows the offer again. **Later** waits a day on this device. **Install** is also in the settings of the first window. In a browser or another window, **How to update** tells you where to go.
3. Back up your library. Choose **Install → Download update**. You can cancel. Arciva checks the size and SHA-256 checksum against the release on GitHub. For a separate check of who built the package, [download and check it yourself](#check-the-package).
4. Finish your work on all devices. Choose **Close and install**. Windows opens the usual setup. On Linux, Arciva replaces the program folder and starts again.

On Linux, the program folder must contain only `arciva` and `_internal`. You need room and permission to unpack the new program next to it. The previous copy stays in a hidden folder called `.arciva-update-…` beside it. Once the new version works, you can remove that copy. Keep the backup of your data.

Without a window, or for a manual update, use the [release packages](https://github.com/JoMe92/arciva/releases/latest).

| System | Update | Remove |
| :--- | :--- | :--- |
| Windows | Run the new setup file | **Settings → Apps** in Windows |
| macOS | [No newer package](#macos) at the moment | Move it to the trash |
| Linux | Close Arciva, delete the old program folder and unpack the new package in its place | Delete the program folder and `~/.local/share/applications/arciva.desktop` |

Your photos are in the [data folder](#data), not in the program folder. They stay in both cases.

- **v0.53.0 starts slower once:** it builds the indexes of the library again. With 300,000 photos on a Raspberry Pi 5, this took 18 to 39 seconds. Do not end Arciva meanwhile.
- **Several computers:** update the server and its [helpers](helpers.md) together. A helper with another version gets no photos.

To build the packages yourself, see [Development setup](backend/dev-guide.md#build-the-desktop-application).
