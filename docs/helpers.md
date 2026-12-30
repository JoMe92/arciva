# Several computers

A small server that is always on, such as a Raspberry Pi, is good at keeping your photos. Developing 2,000 RAW photos takes it long. A faster computer can do that work whenever it is on, and nobody has to think about it.

- **One Arciva is the server.** It has the photos and the database, and you open it on all your devices.
- **Other computers are helpers.** They develop RAW photos, [recognise people and things](user-guide/suggestions.md#people-and-things), render the photos of an export, make films and merge photos. They get each photo only for as long as they work on it, and keep nothing.
- **Nothing depends on a helper.** If it is switched off in the middle, another computer or the server does the photo again.

Only the owner of the server sees and connects helpers. This page has the details. The [user guide](user-guide/devices.md) explains the same in short.

## What happens with a photo

1. The helper asks the server for work. All connections start at the helper, so nothing has to be opened on it.
2. The server reserves a photo for it, and sends the file.
3. The helper calculates, and says again and again that it is still there. If the server hears nothing for 60 seconds, somebody else gets the photo.
4. The helper sends the result. The server checks and stores it, unless it comes too late.

Only the server writes to the database and to the disk with the photos. A helper never needs access to them, and it does not matter whether the photos are on the server, a USB disk or a NAS. While helpers finish photos, the server leaves this work to them.

## Connect a computer

You need the [desktop application](desktop.md) on the computer that should help, in the **same version** as the server.

1. Open Arciva on the server, and choose **Settings → Server → Devices → Show devices → Connect a computer…**. Enter your password. An address and a code appear.
2. Open Arciva on the other computer, and choose there **Settings → Server → Devices → Show devices**. Go to **Help another Arciva**.
3. Enter the address and the code, or paste the link of **Copy both as a link**. Choose **Connect**.

The page on the server says when the computer has arrived. The code works once and for 10 minutes.

![A window with an address and a code](user-guide/images/devices-connect.webp "Connect a computer")

The library of the other computer, if it has one, stays as it is. The two are not mixed.

## See what the devices do

**Settings → Server → Devices → Show devices** shows where the photos are, the server, and all helpers. For each kind of work you see what is left, how long it takes, and who has done it.

![The page with the server, its helpers and the work that is left](user-guide/images/devices.webp "Devices")

| A helper is | This means |
| --- | --- |
| Working, Ready | All is well |
| Paused | You have paused it. It finishes what it has begun |
| Not there | It is off or asleep. It goes on by itself later |
| Needs an update | It has another version than the server, or its program was built differently, and gets no photos. Install the same package of the same version |
| Resting | Several photos failed one after the other. It is tried again after 1 minute, then after 2, 4 and up to 30 minutes |

- **Choose the work:** the switches of a helper turn each kind on and off.
- **Wake up:** see [below](#wake-a-computer-that-sleeps).
- **Rename or remove:** in the menu **⋮** of the helper. A removed one cannot open any photo from that moment on.
- **The server works as well while others help:** off at first, so that looking at photos stays fast. It always works itself when no helper is ready, or when none has finished anything for 5 minutes.
- **Photos that could not be done** are listed with a button **Try again**. The photos themselves are safe.

## Exports

If a helper is there when an export begins, it renders the photos, and the server puts them together. Print pages and originals without changes stay with the server. If the helper disappears, the server goes on.

A film, an HDR photo or a panorama is one piece of work. A helper does it as a whole, and loads all photos of it for that. If no helper takes it within a minute, or if it fails there, the server makes it. Films with videos or music are always made by the server.

An export also goes on if the server is restarted in the middle of it. If that happens twice, it ends with an error, as the export itself may be the reason.

## Wake a computer that sleeps

The server can wake a helper through the network:

- **Wake up** appears on a helper that is not there.
- **Wake it when there is much to do** lets the server do that on its own, as soon as 20 photos wait. It tries at most every 15 minutes.

This works if all of these are true:

- The computer is connected with a **cable**. Most computers cannot be woken over Wi-Fi.
- *Wake on LAN* is on in its BIOS, and in Windows in the settings of the network card.
- Server and helper are in the same home network. It does not work through Tailscale.
- The server is **not** in Docker with its usual network, as the message does not leave that. With `network_mode: host` it does.

The server learns the address of the network card when the helper connects. If the helper itself runs in Docker, that is the wrong one.

Outside of [its hours](#on-the-computer-that-helps), a helper does not help even if it was woken.

A computer that was switched off may start as well, but it helps only once somebody has signed in.

## On the computer that helps

**Settings → Server → Devices → Show devices → Help another Arciva** has these switches:

- **Help:** goes on while the window is closed. It works with low priority, and the computer does not fall asleep while photos are in work. After that it may.
- **Start with the computer:** helps as soon as you have signed in, without opening Arciva.
- **Use the graphics card:** recognises people and things on the graphics card, if there is one. On at first.
- **Only at certain hours:** for example from 22:00 to 07:00. What is in work at the end is finished. During the rest of the day the server shows the computer as *Not there*, and does the work itself.

On Windows, a sign next to the clock shows what the helper does. Its menu opens Arciva, pauses the helper until you turn that off again, or ends it until the next start.

It develops as many photos at once as the processor and the memory allow: one for every 4 cores and 3 GB, up to 4.

Before it uses the graphics card, Arciva tries it with a picture and compares it with the processor. If it finds something else, is slower, or does not answer, the processor does the work, and the switch says why. A server without helpers does the same with its own card, see [Configuration](configuration.md#graphics-card). If it breaks later, the photo is done by the processor. Developing and exporting always use the processor. On Linux, the card needs a driver for Vulkan.

The recognition loads its models from the internet once, about 450 MB.

## Without a window

On a computer without a screen, use the terminal:

```bash
./arciva helper --server https://photos.example.com --code ABCD-EFGH
./arciva helper               # from then on
./arciva helper --graphics off # never uses the graphics card, also from then on
./arciva helper --hours 22:00-07:00  # only at night, or `always`
./arciva helper --disconnect  # ends the connection for good
```

It runs until you press Ctrl + C. To start it with Linux, use a service like the one for [`arciva serve`](desktop.md#without-a-screen), with `helper` instead of `serve`. On Windows, use `arciva-server.exe` instead of `./arciva`.

With Docker, on a computer that has no server. Replace `VERSION` with the version of the server. The image is private at the moment, so [log in first](installation.md#option-b-use-the-published-image):

```bash
docker run --rm -it -v arciva-helper:/data ghcr.io/jome92/arciva:VERSION \
  helper --server https://photos.example.com --code ABCD-EFGH
docker run -d --restart unless-stopped -v arciva-helper:/data ghcr.io/jome92/arciva:VERSION helper
```

If the [originals are at home](home-storage.md) and this computer can open their folder, add `--originals /mnt/photos` once. The helper then takes them from there. On the computer of the storage itself, it does so without being told.

## Security

- A helper sees photos of **all accounts** of the server. Only connect computers that belong to you.
- It has a login of its own that opens only the photos it works on. It cannot see accounts, settings or the database, and the server checks everything it sends. No answer of a helper deletes a photo: if the same RAW photo is imported again in a file with other metadata, only the server itself merges the two.
- It notices when another server answers at the address, and sends nothing there.
- With an address that begins with `http://`, others in the same network could read the photos on their way. Use [Tailscale](desktop.md#phone-and-other-devices) or [https](installation.md).

## Problems

| Problem | What helps |
| --- | --- |
| The server does not answer | Open the address in the browser of the other computer. If that fails too, both are not in the same network, or the server only allows its own computer: **Settings → Phone and other devices** |
| The code is wrong or too old | Choose **Connect a computer…** again for a new one |
| The helper needs an update after the server was updated | Install the same version there. Until then, the server does everything itself |
| It helps, but is slow | Over Wi-Fi, a RAW photo of 50 MB takes longer to arrive than to develop. Use a cable |
| The computer ends or freezes with the graphics card | Turn off **Use the graphics card**, or use `helper --graphics off`, and update its driver |
| It does not wake up | See what [waking needs](#wake-a-computer-that-sleeps) |
| Something else | The log is `helper/helper.log` in the [data folder](desktop.md#data) of the helper |
