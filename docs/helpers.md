# Several computers

A small server that is always on, such as a Raspberry Pi, is good at keeping your photos. Developing 2,000 RAW photos takes it long. A faster computer can do that work whenever it is on, and nobody has to think about it.

- **One Arciva is the server.** It has the photos and the database, and you open it on all your devices.
- **Other computers are helpers.** They develop RAW photos and [recognise people and things](user-guide/suggestions.md#people-and-things). They get each photo only for as long as they work on it, and keep nothing.
- **Nothing depends on a helper.** If it is switched off in the middle, another computer or the server does the photo again.

Only the owner of the server sees and connects helpers.

## Connect a computer

You need the [desktop application](desktop.md) on the computer that should help, in the **same version** as the server.

1. Open Arciva on the server, and choose **Settings → Devices → Show devices → Connect a computer**. Enter your password. An address and a code appear.
2. Open Arciva on the other computer, and choose there **Settings → Devices → Show devices**. Go to **Help another Arciva**.
3. Enter the address and the code, or paste the link of **Copy both as a link**. Choose **Connect**.

The page on the server says when the computer has arrived. The code works once and for 10 minutes.

![A window with an address and a code](user-guide/images/devices-connect.webp "Connect a computer")

The library of the other computer, if it has one, stays as it is. The two are not mixed.

## See what the devices do

**Settings → Devices → Show devices** shows where the photos are, the server, and all helpers. For each kind of work you see what is left, how long it takes, and who has done it.

![The page with the server, its helpers and the work that is left](user-guide/images/devices.webp "Devices")

| A helper is | This means |
| --- | --- |
| Working, Ready | All is well |
| Paused | You have paused it. It finishes what it has begun |
| Not there | It is off or asleep. It goes on by itself later |
| Needs an update | It has another version than the server and gets no photos. Install the same version |
| Resting | Several photos failed one after the other. It is tried again after 1 minute, then after 2, 4 and up to 30 minutes |

- **Choose the work:** the switches of a helper turn each kind on and off.
- **Rename or remove:** in the menu **⋮** of the helper. A removed one cannot open any photo from that moment on.
- **The server works as well while others help:** off at first, so that looking at photos stays fast. It always works itself when no helper is ready, or when none has finished anything for 5 minutes.
- **Photos that could not be done** are listed with a button **Try again**. The photos themselves are safe.

## On the computer that helps

**Settings → Devices → Show devices → Help another Arciva** has two switches:

- **Help:** goes on while the window is closed. It works with low priority, and the computer does not fall asleep while photos are in work. After that it may.
- **Start with the computer:** helps as soon as you have signed in, without opening Arciva.

It develops as many photos at once as the processor and the memory allow: one for every 4 cores and 3 GB, up to 4. Graphics cards are not used yet.

The recognition loads its models from the internet once, about 450 MB.

## Without a window

On a computer without a screen, use the terminal:

```bash
./arciva helper --server https://photos.example.com --code ABCD-EFGH
./arciva helper               # from then on
./arciva helper --disconnect  # ends the connection for good
```

It runs until you press Ctrl + C. To start it with Linux, use a service like the one for [`arciva serve`](desktop.md#without-a-screen), with `helper` instead of `serve`. On Windows, use `arciva-server.exe` instead of `./arciva`.

With Docker, on a computer that has no server. Replace `VERSION` with the version of the server:

```bash
docker run --rm -it -v arciva-helper:/data ghcr.io/jome92/arciva:VERSION \
  helper --server https://photos.example.com --code ABCD-EFGH
docker run -d --restart unless-stopped -v arciva-helper:/data ghcr.io/jome92/arciva:VERSION helper
```

## Security

- A helper sees photos of **all accounts** of the server. Only connect computers that belong to you.
- It has a login of its own that opens only the photos it works on. It cannot see accounts, settings or the database, and the server checks everything it sends.
- It notices when another server answers at the address, and sends nothing there.
- With an address that begins with `http://`, others in the same network could read the photos on their way. Use [Tailscale](desktop.md#phone-and-other-devices) or [https](installation.md).

## Problems

| Problem | What helps |
| --- | --- |
| The server does not answer | Open the address in the browser of the other computer. If that fails too, both are not in the same network, or the server only allows its own computer: **Settings → Phone and other devices** |
| The code is wrong or too old | Choose **Connect a computer** again for a new one |
| The helper needs an update after the server was updated | Install the same version there. Until then, the server does everything itself |
| It helps, but is slow | Over Wi-Fi, a RAW photo of 50 MB takes longer to arrive than to develop. Use a cable |
| Something else | The log is `helper/helper.log` in the [data folder](desktop.md#data) of the helper |
