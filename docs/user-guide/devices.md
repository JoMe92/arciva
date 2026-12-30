# Several devices

Arciva can use more than one computer. A small one that is always on keeps your photos, and a fast one does the slow work whenever it is on. You still have one library, which you open on all your devices.

You do not need this page if Arciva runs on one computer and is fast enough for you.

## How it works

| Role | What it does | Example |
| --- | --- | --- |
| **Server** | Has all photos, projects and accounts. There is exactly one | A Raspberry Pi or mini PC that is always on |
| **Helper** | Fetches a photo from the server, works on it, sends the result back, and keeps nothing | Your Windows PC with a fast processor |
| **Other devices** | Show the library in the browser or as an app | Phone, tablet, laptop |

A helper takes over work that can take hours after a large import:

- develop RAW photos
- [recognise people and things](suggestions.md#people-and-things)
- export photos
- make HDR photos, panoramas, and films without videos and music

It asks the server for one photo after the other. So a fast computer does more of them, and nobody has to distribute anything. If no helper is there, the server does everything itself, only slower.

### What happens with a photo

1. You import a RAW photo. You see it at once, with the picture that the camera made.
2. Your fast computer asks the server for work, and gets the photo.
3. It develops the photo and sends the result back. The server checks and stores it.
4. The developed photo appears on all your devices.

If the computer disappears in the middle, somebody else gets the photo after about a minute. You do not have to do anything.

## What do I need?

| You have | Do this |
| --- | --- |
| One computer | Install the [desktop application](../desktop.md). Nothing else is needed |
| One computer and a phone | The same, and [let the phone in](../desktop.md#phone-and-other-devices) |
| A small server and a fast computer | [Connect the fast one as a helper](#connect-a-computer) |
| The same, and a NAS | Also keep the [originals on the NAS](../network-storage.md) |

**A NAS is not necessary.** Without one, the photos are on the disk of the server, and helpers work the same way. Only read [how to keep your photos safe](#keep-your-photos-safe).

## Connect a computer

You need the same version of Arciva on both computers, and both must reach each other: in the same home network, or with Tailscale. Only the owner of the server can connect a computer.

If the desktop application has no address for the other computer, check [Settings → Server → Phone and other devices](../desktop.md#phone-and-other-devices). You decide who can connect. If you run the server yourself and opened Arciva at `localhost`, reopen it at the address the other computer uses.

1. **On the server,** open Arciva and choose **Settings → Server → Devices → Show devices → Connect a computer…**. Enter your password. An address and a code appear.
2. **On the fast computer,** install the [desktop application](../desktop.md) and open it. Choose **Settings → Server → Devices → Show devices**, and go to **Help another Arciva**.
3. Enter the address and the code there, and choose **Connect**.

![A window with an address and a code](images/devices-connect.webp "The code works once, for 10 minutes.")

That is all. From now on, the computer helps whenever it is on, also while the window of Arciva is closed. Import photos as before: on the phone, or on any computer.

## See what happens

**Settings → Server → Devices → Show devices** on the server shows all computers, what is left to do, about how long it takes, and what each one has done today.

![The server, two helpers and the work that is left](images/devices.webp "The page Devices")

The switches decide what a helper may do. **Pause** stops it for a while, and the menu **⋮** renames or removes it.

## Keep the computer for yourself

You decide on the fast computer when it helps, under **Help another Arciva**:

![The switches of a computer that helps](images/devices-help.webp "Help another Arciva")

- **Help** turns it on and off.
- **Start with the computer** lets it help without opening Arciva.
- **Only at certain hours** is good for the night, for example from 22:00 to 07:00.
- **Use the graphics card** makes only the recognition of people and things faster. It is new, so it is off at first.

On Windows, a small sign next to the clock shows what the helper does. Choose **Pause** in its menu before a game or a video call.

You can switch the computer off at any time. Another computer or the server does the photo again that was in work.

## Keep your photos safe

A helper is not a copy of your photos. Arciva backs up projects, ratings, edits and accounts every night, but **not the photos themselves**.

| Where the photos are | What to do |
| --- | --- |
| On the disk of the server | Connect a USB disk. Let whoever runs the server put the [backup of Arciva](../backup.md#where-backups-are) on it, and copy the [photos](../self-hosting.md#backup) there regularly |
| On a NAS | The backup of Arciva goes there by itself. Make a copy of the NAS as well, because it can break too |

If the server breaks, another computer can [take over](../backup.md#take-over-with-another-computer). What you changed since the last backup is then lost.

## Open Arciva away from home

There is always one server. You choose where it stands, and how you reach it:

| Way | Choose it if | Keep in mind |
| --- | --- | --- |
| **At home, with Tailscale** (recommended) | Only you and your own devices need Arciva | Install [Tailscale](../installation.md#use-it-from-a-phone-or-another-computer) on each device. Others cannot open your Arciva. For galleries, see below |
| **At home, with an address on the internet** | Others should open your Arciva, or [galleries](exporting.md#share-a-gallery) on it | Works only while the server and your internet connection are on |
| **On a rented computer,** for example with a hosting company such as Fly.io | Arciva should work even if your connection at home is off | All photos are with the company, and you pay for their space each month. Every import has to go up through your connection first |
| **On a rented computer, with the [originals at home](#originals-at-home)** | The same, but your originals should live on your own NAS | Full size and exports need your connection at home |

To share galleries on the internet, you do not have to open your Arciva: with each of these ways, it can send copies to a small [gallery host](../gallery-host.md).

With all of them, your fast computer at home can help. Once connected, it always calls the server itself, so you do not have to open anything on it.

All but the first need somebody who knows how to run a server, see [On the internet](../self-hosting.md#on-the-internet). [A server on the internet](../public-server.md) has the steps for a rented server, such as one of Hetzner, and for Fly.io.

## Originals at home

If Arciva runs on a rented computer, a NAS or another computer at home can keep all originals and a backup every night. The rented computer then only needs space for the previews. Whoever runs the server sets it up once, see [Originals at home](../home-storage.md).

This is what you notice:

| | |
| --- | --- |
| **A small house on a photo** | It is not at home yet. The mark disappears by itself |
| **"All photos are at home. You can erase the card."** | Appears at the end of an import. Before, a photo may exist only once |
| **Full size takes some seconds** | The original comes from home first |
| **"The storage at home is not connected"** | The computer at home or its connection is off. Browsing, rating and editing go on. Full size, exports and downloads work again once it is back |

**A full memory card** goes fastest if you are at home: copy it into the folder `arciva-incoming` on the NAS. The photos appear as soon as their small previews are on the server. This is for photos of the owner. For your own account, ask the owner which folder to use.

**An export** can go to the NAS as well: choose **Store on the storage at home** in the export window. You find the files in the folder `arciva-exports`.

**Deleted photos** stay at home for 30 more days after they have left the trash, in the folder `arciva-removed`.

## What does not work

- **Without the server, nothing works.** If it is off, helpers wait, and you cannot open the library.
- **Two servers cannot share one library,** for example one at home and one with a hosting company.
- **One photo or film is never split.** Two helpers are faster with many photos, not with a single one.
- **The network sets the limit.** Use a cable. Over Wi-Fi, a RAW photo can take longer to arrive than to develop.
- **Browsing, searching and zooming** do not become faster. They always run on the server and on your device.
- **A helper sees photos of all accounts** while it works on them. Only connect computers that belong to you.

## If something does not work

**The computer cannot connect.**
Open the address in the browser of that computer. If no Arciva appears there, both are not in the same network, or the server only lets its own computer in: see [Phone and other devices](../desktop.md#phone-and-other-devices).

**It says "Needs an update".**
Install the same version of Arciva on both computers. Until then, the server does the work.

**It says "Not there".**
The computer is off or asleep, or it is not one of its hours. It goes on by itself later. A sleeping one can often be [woken by the server](../helpers.md#wake-a-computer-that-sleeps).

**Some photos could not be done.**
They are listed on the page with **Try again**. The photos themselves are safe.

More details, also for computers without a screen, are in [Several computers](../helpers.md).
