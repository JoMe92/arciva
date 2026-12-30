# Arciva on the phone

On Android you can start with the photos of this phone alone. To see the same library in a browser and on several devices, connect to [a server or a computer with Arciva](../installation.md#use-it-from-a-phone-or-another-computer).

The lock and system notifications use the language set for the app on your phone. The language inside Arciva can be changed separately in Settings. If the lock screen is too short for the text, scroll to **Unlock**.

| | App for Android | From the browser |
| --- | --- | --- |
| Phones | Android 8 or later | Android, iPhone and iPad |
| Get it | [Download a file](#app-for-android) | [Add it from the browser](#from-the-browser) |
| Address of the server | Optional. `https://`, or `http://` in a network you trust | `https://` |
| Backup of the phone, also while Arciva is closed | Yes | No |
| Work without a connection | Albums on the phone and projects you have kept | No new photos |
| Memory cards and drives | Yes | Only by choosing files |
| Lock with fingerprint, face or code | Yes | No |

There is no finished app for the iPhone yet. Add Arciva from the browser there.

## App for Android

The app is not in the Play Store. You get it as a file from GitHub.

### Install the app

1. On the phone, download [arciva-android.apk](https://github.com/JoMe92/arciva/releases/latest/download/arciva-android.apk). It belongs to the [newest release](https://github.com/JoMe92/arciva/releases/latest). If the link leads nowhere, the app is still being built, or that release has none.
2. Open the file. Android asks whether your browser may install apps. Allow it, go back, and choose **Install**. The words differ a little between phones. You can take the permission back afterwards.
3. Google Play Protect may say that it does not know the app. Only continue if you got the file from the page above.

If you download the app on a computer first, you can check that the file is complete. Download [arciva-android.apk.sha256](https://github.com/JoMe92/arciva/releases/latest/download/arciva-android.apk.sha256) into the same folder. On Linux, `sha256sum --check arciva-android.apk.sha256` must answer **OK**. On Windows (`Get-FileHash arciva-android.apk`) and macOS (`shasum -a 256 arciva-android.apk`), compare the result with the one in the file. This finds damaged downloads, but does not prove where the file comes from. Releases up to v0.54.0 have no such file.

### Use it on this phone

1. Choose **Use on this phone**. You can start in airplane mode, without an account or an address.
2. Open **This phone** and choose the albums Arciva may show. Allow access to the photos you need.
3. Open a photo in a project. With Android 10 or later you can crop it, adjust light and colour, paint a mask on a layer and repair a spot with **Heal** or **Clone**.
4. Choose **Export** to save a separate JPEG or share it with another app. Your original stays as it was. An app you share with can send the copy elsewhere.

When you choose **Download** for a file already on this phone, Arciva confirms the save after Android finishes. If saving fails, check the free space and permissions, then choose **Try again** in the message.

Without a server, Arciva does not upload your library. If the Android WebView crashes, Android may send a crash report to Google if you have allowed this on the phone.

### Switch between Phone and Cloud

If you already connected the Android app to a server, you can still edit photos from your Android gallery when the server is off.

1. Choose **Phone** at the top of **Projects**, **Library** or **This phone**. If Arciva is waiting for the server or asking you to log in, choose **Open phone photos**.
2. Allow Arciva to see your photos. Arciva starts with the camera album. For screenshots or other folders, choose **Albums → Add albums**. If Android gives Arciva access to selected photos only, choose **Select more or allow all…** under **Albums**.
3. Open **Phone photos** in **Projects**, or the project you chose for the album. Open a photo, edit it and choose **Export** for a separate JPEG. A photo that is also in the cloud opens here as long as its original is still in the gallery.
4. Choose **Cloud** to go back to your saved server. If the session has expired, log in again. With the server off, only the parts of the account already available offline can open.

Arciva remembers the last choice. **Phone** pauses cloud backup even after closing the app. Choosing albums there only controls what you see on this phone. Returning to **Cloud** resumes any backup you had enabled, using its own rules.

The same original can have different projects, stars and edits in the two libraries. Switching keeps them separate. To copy local work into your account, use **Take over** when Arciva asks about projects without an account. Check the account first.

Anyone who can open the app can use **Phone**. Switching leaves you signed in to **Cloud**. On a shared device, log out to protect your account.

### Save your work before changing phones

1. Open **This phone → Projects, stars and edits as a file** and choose **Save as a file…**. Keep the file somewhere safe outside the phone. It is not encrypted and contains project and photo names.
2. Copy the original photos separately. The file contains no photos, and an exported JPEG cannot restore individual edits.
3. On the other phone, give Arciva access to the albums and choose **Read a file…** in the same section. Check the counts before clearing the old phone. If a photo is missing, its stars and edits wait for it.

If Android denies access to the original photos, the edits stay on your phone. Touch and hold the icon of the app you used. Open **App info → Permissions** and check photo access. Then try saving the file again. Arciva and Arciva Local have separate permissions.

Removing a photo from Arciva leaves the original in the gallery. On Android 11 or later, deleting it from the phone takes a second confirmation. Look in the Android trash if you change your mind.

[Without a server](#without-a-server) says more about projects, this file, deleting and connecting a server later.

The separate [Arciva Local build](../mobile/android.md#build-it) starts here automatically. Android gives it no internet permission. It has its own library and cannot connect to a server later.

### Connect it with your server

1. Choose **Connect with your server** at the start or in **Settings**. Enter the address that opens Arciva in a browser, for example `photos.example.com`. The [desktop application](../desktop.md#phone-and-other-devices) shows its address in the settings.
2. Choose **Connect**, and log in with your account.

If the address check fails, the cursor returns to **Address**. Read the message below it, correct the address or check the connection, then choose **Connect** again.

When you first open Arciva, you can go back from the address form and choose **Use on this phone** instead. Tap **Back** or use Android’s Back button or gesture. If Arciva is connecting, wait for the result first.

Check the account before bringing your local projects into it. To use another server, log out and choose **Change server** on the login page.

If Arciva asks what to do with the library when you log out, choose **Keep locked** on a shared phone. Only the same account on the same server can open it again. **Open on this phone** allows anyone using the phone to see it without logging in. This option is unavailable if the phone already has separate local projects. **Remove from Arciva** leaves the photos in the Android gallery. [More about it](#when-you-log-out).

With `http://`, others in the network can read your password and photos on the way. Use [an encrypted connection](../installation.md#use-it-from-a-phone-or-another-computer) if you can, for example with Tailscale. It also works when you are not at home.

### Back up the photos of the phone

1. Open the menu **⋮** of the library and choose **This phone**, then **Set up the backup**. Allow Arciva to see all photos.
2. Choose the albums. At first, it is only the camera.
3. Choose a **project**, or make a new one. In a project you can rate and edit the photos. Without one, they only go to your library.
4. Choose **Save**.

If you use the [AI](suggestions.md#switch-on-the-ai), the app then asks once whether it may also look at the [photos of your phone](suggestions.md#photos-of-your-phone). Without an answer, it may not.

New photos and videos are then sent by themselves, also while the app is closed. Until then, they are in your library with **On phone** or **Waits for Wi-Fi**, and you can [work with them already](#photos-that-only-the-phone-has).

**Several rules.** With **Add rule**, other albums can go to another project. An album belongs to one rule. Each rule has two choices of its own:

- **Also with mobile data:** otherwise the photos wait for Wi-Fi. A Wi-Fi that Android calls metered counts as mobile data.
- **Only new photos from today:** leaves out what came to the phone before.

You can also begin at a project: choose **Photos of this phone** in its menu **⋮**, or **Back up photos of this phone into it** when you make a new project.

Under **Settings → Photos → Backup of this phone**, you can see how many files are waiting, failed or too large. “No uploads pending” covers only the files selected for backup. A photo you deleted in Arciva can still be on your phone. Choose **Open “This phone”** to check your rules and see what they leave out.

**This phone** shows for each rule how many photos are backed up, how many wait and why, and which ones could not be sent. It also counts photos that belong to no rule, and files that are larger than your server accepts. A first backup of many photos takes several days, or one evening if you leave Arciva open.

**A Wi-Fi without internet** is enough if your server is in it. If photos wait there, **This phone** says why:

- **Android does not use this Wi-Fi:** the phone uses mobile data instead. Open the Wi-Fi settings of the phone and choose to stay connected.
- **Waits for Wi-Fi with internet:** update Arciva on your server and open the app once in your network. Then the app recognises the server. With Android 8, the backup always waits for internet.

You may swipe Arciva away from the list of recent apps, and the backup goes on. Only **Force stop** in the settings of Android ends it, until you open Arciva again.

- **Sort out phone photos** shows [what could go](library.md#sort-out-the-photos-of-your-phone).
- Photos you delete in Arciva stay on the phone, and are not sent again.
- If you delete the project of a rule, new photos go to your library, and the rule asks for another project.
- If you take a photo out of a project and later set up a new phone with the same photos and a rule for this project, the photo is put into it again.
- After a change to another server, the rules wait until you turn on the backup again, and you have to choose their projects again.
- Other people can use the app on the same phone, see [Several accounts on one phone](#several-accounts-on-one-phone).
- **Free up space** deletes photos from the phone that are safely on the server. Arciva checks each one right before. Needs Android 11 or later. With **Also what I deleted in Arciva**, photos also go from the phone that you have deleted in Arciva for good, for example after sorting out, whatever their age. To delete only these, choose **None of them** above. They are nowhere any more afterwards. Android asks you once more before anything goes. It does not ask about files that it does not know as photos, often RAW files from a memory card, so Arciva asks about these itself. Photos in the trash of Arciva stay on the phone until you empty it. Arciva also empties it by itself after some time, and then these photos count as deleted for good.

### Photos that only the phone has

You do not have to wait for the backup. Photos of the albums you have chosen are in your library at once, with **On phone** on their picture. Add them to a project to rate and edit them. Your stars and edits follow by themselves as soon as the server has the photo and Arciva is open.

Some things need the server, and are not offered for such a photo until it has arrived:

- **Auto**, turning, object selection, automatic dust removal, filling from an image and developing film
- date, place, title and keywords, stacks, and merging photos
- galleries, printing, contact sheets and films. These windows say how many photos they leave out.

Good to know:

- **Editing** such photos needs Android 10 or later. You can rate them on every phone.
- **Zoom** works offline. For an unedited JPEG, Android can show the visible part straight from the original once you stop moving. For edits, unsupported files or a missing original, the preview stays in place.
- **The date** is the one on the clock of the camera. Some cameras write no time zone, and Android then does not know the date. Arciva reads it from these photos in the background. With thousands of them, this can take some minutes after an update.
- **RAW photos** show the picture that the camera has put into the file, and Arciva says how large it is if it is small. The server develops the file itself, so colours and details can change a little when it has arrived.
- **Videos** can be rated. **Play in the gallery** opens them in the gallery of the phone.
- **Export:** if one of the photos is only on the phone, the phone makes the files itself, as JPEG with up to 24 megapixels. Photos of the server among them have up to 2048 pixels.
- To remove or delete a photo that only the phone has, use the gallery of the phone. [Without a server](#remove-or-delete-photos), Arciva can do it.

**This phone** also shows what needs your attention:

| Card | Meaning |
| --- | --- |
| **Changes that wait** | Stars and edits that your server does not have yet, with the reason. **Free up space** leaves these photos on the phone. |
| **Changed by another app** | Another app has saved a photo anew that you had rated or edited. **Take over** gives the new picture the stars, edits and projects of the old one, **Delete edits** removes them for good. |
| **Photos that are gone** | They are not in the gallery any more, and the server never got them. If they come back, their stars and edits are still there. **Remove from Arciva…** deletes them for good. |
| **In the trash of Arciva** | Restore them in the [trash](library.md#trash) to have them backed up again. |
| **Deleted in Arciva** | They stay on the phone and are not sent again. **Free up space** can delete them there, too. To have one back, choose it under **Import photos** in a project. |
| **Photos of another server** | From the time before you changed the server. **Take over** copies projects, stars and edits to the new one, and they are sent with the photos. With **Begin empty** they stay locked on the phone, and you can still take them over later. Only photos from the time with the same email are shown. |

If you use another email on the new server, choose **Take over photos of another login…** at the end of the page, and enter the email of before. If you used it with several servers, choose the photos you want; the others can follow in the same way.

### Without a server

[Choose **Use on this phone**](#use-it-on-this-phone) on the first page, and allow Arciva to see your photos. Your camera album is then in the library. Without a server, Arciva sends nothing, and shows no maps.

- **Stars and edits need a project.** Arciva puts all photos into **Phone photos** by itself. Make projects of your own for a trip or a day, and add photos to them.
- **More albums:** open **⋮ → This phone**. If you remove an album there, no new photos come from it, and those that are in Arciva stay.
- **Only some photos:** Android 14 and later can give Arciva single photos instead of all. Arciva then shows exactly these, and new ones do not come by themselves. **This phone** and an empty library offer to choose more or to allow all.
- **Memory cards** are copied to the phone, into the project you name.
- **From other apps:** share a photo with Arciva and choose a project. If the phone cannot load the shared photos, choose **Try again**. If cancelling fails, your destination stays in place. If the gallery does not have it yet, it is saved in the album `Arciva/Shared`, unchanged.
- **RAW photos** show the picture that the camera has put into the file. A server develops them.

#### Save your work as a file

Nobody else has your projects, stars and edits. If the phone is lost, so are they. **This phone → Save as a file…** puts them into one file, at a place that you choose. Keep it somewhere else, for example in a cloud storage or on a computer. Arciva reminds you at the first edit, and again after a month if there is something new.

- The photos themselves are **not** in the file. Back them up in another way.
- The file is not encrypted. It has the names of your projects and photos, but no password and no email.

**Read a file…** brings everything back, also on a new phone. Arciva finds the photos by their content, whatever they are called there. For photos that are not on the phone, stars and edits wait until they come. What you have changed on this phone later stays.

#### Remove or delete photos

Choose photos and then **Remove…**:

- **Only from Arciva:** the photos stay in the gallery. **This phone → Bring back…** shows them again, with their stars and edits.
- **Also from this phone:** they go to the trash of the phone, and Android asks you once more. This may be your only copy. If you restore a photo in the gallery app before Android empties the trash, its stars and edits are there again. This is only possible from Android 11, because older versions have no trash.

#### Connect a server later

Open **Settings**, enter the address under **Connect with your server** and log in. Arciva then asks once whether this account gets the projects, stars and edits of the phone. Nothing of them goes to the server before you answer.

- **Take over:** they belong to your account from now on. The albums become rules of the backup, which begins when you turn it on under **This phone**. Photos that the server knows already are not doubled. Photos that you have removed from Arciva are not sent.
- **Keep apart:** nothing is sent or deleted. You can still take them over later under **This phone**.

If the login does not work, the login page leads back to the phone without a server.

#### When you log out

Arciva asks what happens with the projects, stars and edits on the phone:

| Choice | Meaning |
| --- | --- |
| **Keep locked** | Nobody sees them until you log in again with this account on this server |
| **Open on this phone** | Arciva goes on without a server, and whoever has the phone sees them. Only projects with photos in the gallery of this phone appear. The others stay on the server and are there again after your next login |
| **Remove from Arciva** | They are deleted. The photos stay in the gallery, and nothing on the server changes |

If some changes have not reached the server yet, Arciva says how many, and offers to save them as a file.

### Work without a connection

Open a project, and choose **Keep on this phone** in its menu **⋮**. Leave Arciva open until everything is loaded. Without a connection, you can then look at the photos, rate and edit them, and export them as JPEG. Your changes are sent when the server is back. **Remove from this phone** in the same menu ends this.

Photos that you have looked at before often open as well. The app keeps about 2 GB of them, the newest ones, and clears up when it starts.

New photos of the phone are in the library and in their project at once, also if they are not sent yet. If you open a list for the first time without a connection, Arciva shows the photos of it that are on this phone. The number then says **on this phone**, and the message at the bottom says that photos and projects of your server are missing. They appear by themselves when it can be reached.

While there is no connection, a sign on each photo and project says whether it is worth opening:

- **Phone with a check mark:** opens from this phone. For a project, this means all its photos.
- **Cloud:** opens only with the server. Videos always need it, and so do photos that were backed up from this phone but not opened in Arciva yet. Choose **Phone** to open the original if it is still in the gallery.
- **A project without a sign:** some of its photos open. The signs inside show which ones.

### Save mobile data

On the way, Arciva sends your stars, edits and other changes and loads the lists, which are small. It loads pictures only if you want them:

- A photo whose picture is not on the phone is shown **blurred, with a cloud**. It is safe on your server.
- The line above the photos says how many these are. **Load these** loads what is on the screen, or the whole project, and says before about how much it is. It stops when your amount for the month is reached. **Allow for 15 minutes** and **Allow for this project** load everything for a while. **With a picture on this phone** hides all others.
- An open photo starts with the largest picture that is on the phone. To judge the sharpness and to edit, load the large one.
- Before a video, an import by hand, a memory card, a download or anything else that is large, Arciva asks you.
- If Arciva cannot start a download, choose **Try again**. Arciva checks whether it may use mobile data again. Android shows when the download finishes.
- What you began on Wi-Fi does not go on with mobile data: an import, a memory card and a download wait for the next Wi-Fi and then continue by themselves. For an import, **Go on** or **Use mobile data** continues it at once.
- If your server has no HTTPS, the app for Android asks once whether it may show notifications when you download something. They say how far the download is, and have a button to cancel it. Logging out ends open downloads.
- While pictures are saved, zooming in shows the picture that is on the phone, without the sharp part of the original. Finding objects and filling gaps in the editor runs on your server, so that no model has to be loaded.

Under **This phone → With mobile data**, you choose what is loaded: **Nothing** (also no maps), **Changes and lists** (as at first), **Also pictures, up to an amount** a month, or **Everything**. It also shows how much Arciva has used this month. The rules of the backup have their own choice, and what they send counts too. A metered Wi-Fi counts as mobile data.

Before a trip, load a project on Wi-Fi with **Keep on this phone**, or with **Keep small on this phone** if you only want to look at it. That needs about a thirteenth of the space.

### Import a memory card

Connect the card or drive to the phone, open **Import** in a project, and choose **Memory card or drive**. Android asks for a folder. On an SD card, choose `DCIM`. With **Copy to this phone first**, you can take the card out after the copies are made. Nothing on the card is changed.

The copies are in the folder `DCIM/Arciva` of the phone. Android 15 does not take every RAW format there: not 3FR, CR3, DCR, FFF, IIQ, KDC, MEF, MOS, MRW, ORI, RAW, RWL, SR2, SRF and X3F. Those files are in `Documents/Arciva`. The gallery of the phone does not show them, but Arciva sends them like all others.

- **Do not remove the app before they are sent.** After it was installed again, Android does not show it these files any more, and they are not backed up. They stay on the phone. To get them, import the folder `Documents/Arciva` as if it was a memory card.
- **Erase the card only if nothing is missing.** If a file failed, Arciva names it and says that the card is still needed. **Try again** only copies what is missing.
- **If you copied a card with an app from v0.52.0 to v0.54.0:** these versions left out the formats above, and still said that you can take the card out. If you have not erased the card yet, import it again into the same project. Arciva only copies what is missing.

Photos of the card count as photos of your camera, so the AI may see them if it is on. Android also offers the storage of the phone here. Photos from there, and from folders called `Camera` or `Screenshots` on a card, could be [photos of your phone](library.md#photos-of-your-phone), and the AI only sees them if you have allowed all of these.

### Lock the app

**Settings → General → Lock Arciva on this phone** asks for your fingerprint, face or the code of the phone when you open Arciva, and after a minute away.

### Several accounts on one phone

Several people can take turns in the app, each with an account of their own. Only one of them can have the backup: the photos of the phone go to that account, and only while it is logged in.

- Each account has its own rules. Nobody sees the projects of another account, what it has backed up, or which files failed. Everybody sees the names of the albums, as they belong to the phone.
- If you turn on the backup for your account, that of the other one waits until they turn it on again. Arciva says so before.

**If two accounts have used the app from v0.50.0 to v0.52.0 on one phone:** these versions had one backup for both. The second account saw how many photos were backed up and the names of files that failed. It could change the albums and the network, or turn the backup off. If it turned the backup on for itself, photos of the chosen albums went to its library from then on. Install the new version of the app, and then:

1. Log in with the account that should get the photos, and open **This phone**. **Back up new photos and videos** has to be on.
2. Look at each rule: the albums, and whether mobile data may be used. **Change** corrects them.
3. Photos that went to the library of the other account stay there. Look there, and delete what does not belong there.

### Update or remove the app

- **Update:** if the owner allows daily checks on the server, a connected phone offers **Download for Android** when a newer app is ready. This also works for other accounts. **Later** hides the notice for a day. The download stays in **Settings**. Open the file and confirm the update in Android. Your login and settings stay. Without a server, the app stays offline. For the standard app, [download the new file](#install-the-app) in your browser. Arciva Local needs a new build of its own.
- **Update the server first, then the app.** The app may be newer than your server. What such a server cannot save yet, for example looks, lines for the perspective and grain like film, is switched off then, with a note. If an edit has some of it already, the app says **The server needs an update to save this**, keeps the edit on the phone and sends it after the update of the server. Stars and all other edits are saved as always.
- **Before uninstalling or clearing app data**, [save your local work](#save-your-work-before-changing-phones) or check that it has reached your server.
- **Android refuses the update:** if you installed a test version before, remove it once. Its signature is another one.
- **Remove:** as any other app. Photos on the server and in the gallery of the phone stay. Edits that were not sent yet are lost, so open Arciva with a connection first.

## From the browser

Installing requires an `https://` address. If yours starts with `http://`, ask whoever runs the server to set up [an encrypted connection](../installation.md#use-it-from-a-phone-or-another-computer).

- **Android (Chrome):** open Arciva and accept the offer to install it, or choose **Install app** in the browser menu. After **Not now**, the offer waits in the settings of Arciva under **General**.
- **iPhone and iPad (Safari):** tap **Share**, then **Add to Home Screen**.

Arciva needs a connection to the server then. Without one, it opens, but does not show new photos.

## Move around

In a project, the bar at the bottom leads to **Photos**, **Info**, **Edit**, **Project** and **Export**. Turn the phone on its side and the bar moves to the left, in the same order.

With a photo open, tap **⋮**. Choose a tab at the top of the menu. Arciva shows only the tabs with commands you can use.

- **Actions** lets you copy edits, turn the photo, remove it from this project or move it to the trash.
- **Photo info** lets you change the date, place, title and keywords.
- **Share** has printing, galleries, collages, social media images and the slideshow.
- **Project** lets you work with stacks, add the photo to another project, keep photos on the phone and open the settings.

![A project on a phone](images/phone-grid.webp "Photos") ![An open photo on a phone](images/phone-photo.webp "One photo") ![Editing on a phone](images/phone-edit.webp "Editing")

| Gesture | Effect |
| --- | --- |
| Tap a photo in the grid | Open it |
| Tap an open photo | Hide or show the bars and tools |
| Swipe | Next or previous photo |
| Pinch an open photo | Zoom |
| Double tap | Zoom in or out |
| Pinch the grid | More or fewer columns |

In a project or the library, use **+** and **−** at the bottom right of the photo to zoom. Tap the scale between them to see the whole photo again. The button next to **+** shows **Only the photo**. Tap it again to bring the controls back. When you compare photos, the zoom buttons at the top work on all of them together.

To work with several photos, choose **Select** in the grid and tap them. The bar at the bottom then shows what you can do with them.

![Three selected photos on a phone](images/phone-select.webp "Select") ![The details of a photo on a phone](images/phone-info.webp "Info") ![The export on a phone](images/phone-export.webp "Export")

## Get photos from the phone into Arciva

- **In the app for Android:** open **Import** in a project and choose **From this device**. You can close the app afterwards. The photos are sent like those of the backup, with mobile data only if the rule of the project allows it. If the project has no rule, they wait for Wi-Fi.
- **In a browser, or into the library:** keep Arciva open until the upload is done, because phones stop apps in the background.
- **By itself:** with the [backup of the app for Android](#back-up-the-photos-of-the-phone).
- **From other apps (Android, if Arciva is installed in one of the two ways):** share photos in your gallery and choose **Arciva**. The **Import** page shows how many photos you shared and asks where they should go. Until then, only the account that was logged in while you shared them sees them, for up to a week.

## Get photos out

Export up to ten photos and choose **Share or save to photos** to send them to a messenger or save them in your gallery.
