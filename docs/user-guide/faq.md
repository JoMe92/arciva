# Questions and problems

## Photos

**Some photos of my project are missing.**
Rejected photos are hidden at first: switch off **Hide rejects** in the filters. Check for other active filters or a date, then look in the [trash](library.md#trash). Photos you removed from the project are still in the library.

**A photo stays in "processing".**
Large RAW files take a while, mainly during a big import. If the project says that photos are not being processed, or if nothing changes, ask whoever runs the server to check the [worker](../self-hosting.md#problems).

**A photo says "Not uploaded".**
Arciva was closed during the import, before this photo arrived. Import the same file again: it fills the empty place, and nothing is stored twice. Or move the place to the trash. After a day, Arciva takes it away by itself. Your file is still where you imported it from.

**I imported photos, but there are fewer than before.**
Exact duplicates are stored once, and files that are not photos are left out.

**My photos have the wrong time.**
The camera clock was probably wrong. Correct all of them in one step with [Move](library.md#correct-the-capture-date).

**I deleted a photo by accident.**
On Android without a server, check the phone gallery first. If you also confirmed deletion there, check the Android trash.

With a server, open the trash in the library and choose **Restore**. After 30 days, or **Delete for good**, only a [backup](../backup.md) of the server helps.

**Arciva takes longer to start after an update.**
This happens once if the update prepares the database for faster lists. With 300,000 photos, version 0.53.0 needs about 20 to 40 seconds for it on a Raspberry Pi 5. Your photos do not change.

**A page says "No connection".**
Your photos are not gone. They are on your server, and this device cannot reach it right now. What you have already opened stays in sight. The rest loads by itself as soon as the connection is back. If you open Arciva like this, you are still logged in: it goes on by itself, too.

## Editing and export

**My RAW photo looks different from the JPEG of the camera.**
The look of the camera is not part of a RAW file. Choose it in the tool **Camera profile** of the part **Develop**, see [RAW photos](raw.md#choose-a-camera-profile).

**Do my edits change the original?**
No, the image stays as you imported it. Only stars, colours and picks are added to the details of the file, see [Rate photos](choosing.md#rate-photos).

**A photo looks different in another project.**
Every project has its own edits. Use **Info → Also in → Use adjustments** to take them over.

**My export is no longer available.**
Exports are kept for 24 hours. Start it again.

**My export presets are gone.**
They are stored in the browser. Another device or cleared browser data means new presets.

## Several devices

**My import takes hours.**
Large RAW files are slow on a small server. A faster computer can [do that work](devices.md#connect-a-computer) whenever it is on.

**May I switch off the computer that helps?**
Yes, at any time. Another computer or the server goes on, and no photo is lost.

**Do I need a NAS?**
No. The photos can stay on the disk of the server. [Copy them](devices.md#keep-your-photos-safe) to a second disk regularly.

**The server is broken. Is everything lost?**
Not if you have the photos and a backup on another disk. Another computer can then [take over](../backup.md#take-over-with-another-computer).

**Can I use one Arciva at home and one on the internet together?**
Not with one library. There is always one server, see [what does not work](devices.md#what-does-not-work).

## Account and access

**Why is there no password field yet?**
Arciva first checks whether the server already has an account. You then see **Log in** or **Create the first account**. If the check fails, check your connection to the server and choose **Try again**. In the phone app you can also choose **Change server**.

**I forgot my password.**
There is no email for this. The owner of the server can [set a new one](../self-hosting.md#accounts-and-passwords): for others in the settings, and for the own account with a command on the server.

**I log in, but land on the login page again.**
You probably use an `http://` address. The server needs [an encrypted connection](../installation.md#use-it-from-a-phone-or-another-computer).

**Logging in is refused although the password is right.**
After 10 wrong attempts, wait a minute, and after 60 up to an hour. If somebody else tries passwords for your account, you can still log in on devices that you used before.

**I lost the phone with my codes.**
Enter one of your recovery codes instead. Without them, the owner of the server can remove the second factor.

**Arciva reports a device that I do not know.**
Open **Settings → Account**. Names such as "Chrome on Android" can also be yours, for example in another browser. If not, log it out, change your password and turn on the [second factor](../self-hosting.md#second-factor).

**Arciva says that the connection is not encrypted.**
You can see this warning in the app or in a browser when you log in or create the first account. Others in the same network can then read your password and your photos. Ask whoever runs the server for [an encrypted address](../installation.md#use-it-from-a-phone-or-another-computer), and do not log in on a public network.

**Can others on the server see my photos?**
Not in Arciva: each account has its own library. Whoever runs the server can open the files on its disk, and set a new password for your account.

**Can I share a project with another account?**
No. Share a [gallery](exporting.md#share-a-gallery), or export the photos and send them.

**I cannot install Arciva on my phone.**
Installing from the browser needs HTTPS. The app for Android also works without. See [Arciva on the phone](phone.md).
