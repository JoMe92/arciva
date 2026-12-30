# App for Android

How to install and use it is in the [user guide](../user-guide/phone.md#app-for-android). This page is for those who work on it.

The file is attached to each [GitHub release](https://github.com/JoMe92/arciva/releases/latest), and the app is not in a store yet. It can work with the gallery alone or connect with a server. It shares and saves exported files. It backs up the photos of the phone, shows them in the library, frees up space, and imports memory cards and drives. Without a connection, it shows and edits what it has kept. More is planned, see the [plan](../../openspec/changes/mobile-app/tasks.md).

[ADR-0012](../architecture/adrs/ADR-0012-mobile-app.md) explains how it is built.

| Folder or file | Content |
| --- | --- |
| `frontend/` | The interface, the same as in the browser |
| `frontend/src/shared/native.ts` | What the interface uses of the app |
| `mobile/android/` | The app, in Kotlin with [Capacitor](https://capacitorjs.com) |

## Switching libraries

On a connected installation, `ArcivaServer.state` reports `canSwitch`. With `parked` set, the configured origin and server key remain in preferences, while `Server.saved` returns null. The app starts the local WebView at `https://arciva.invalid` and uses the empty library scope. The standalone build and an installation without a saved server have no switch.

Before `switchLibrary`, the page waits for local writes to the outbox. The plugin saves cookies in the WebView, persists the choice, invalidates the old page and opens a fresh activity. It neither contacts the server nor runs logout or disconnect cleanup. The old account's answers, shares, changes and backup rules remain with that account. The local gallery uses its own albums. On return the app opens the saved origin and follows its normal session checks.

The local page uses the network restrictions of standalone mode. Backup scheduling follows the active library. Cloud workers check the active server again before new transfers. A request already in flight or a download already handed to Android can finish. Late cloud replies cannot replace the current login.

Version 4 of `library.db` lets one MediaStore file belong to a photo in each library. The migration keeps existing places and dates. A gallery scan can replace a place only in its own scope. Deleting a file from Android still affects every library that uses that file.

See the [design and alternatives](../../openspec/changes/phone-cloud-switch/design.md) and [bridge contract](../../openspec/changes/phone-photos/contract.md#without-a-server).

## Editing on the phone

The grid admits up to three reads at a time. Removing the last tile of a photo cancels its pending read. Source and edited pixels share a cache of 24 to 96 MiB on Android, or 48 MiB if the WebView does not report memory. The editor uses recent render times to choose a draft of 512 to 960 pixels for the next photo. A draft is used only while a control moves.

For exposure, levels, colour temperature and channel curves the worker can ask Chroma Lab for a table of 256 values per channel. It tries WebGL 2 after a slow draft. The phone must produce identical bytes and finish sooner, including the time to read the result. If it loses the graphics context the worker returns to WebAssembly.

For a JPEG of a local photo the page sends the library ID, edits, size, quality and file name to `ArcivaFiles.render`. Android looks up the current version of the file in the user's library and decodes upright sRGB pixels. A single full photo at a time enters the native renderer. It uses Chroma Lab v0.9.0, like the page, on up to three worker threads. Keep both versions together when updating. The JPEG goes to a private file. The page gets an ID to save or share it. The app drops unused copies when the dialog closes. Shared copies are kept for the receiving app and cleaned up after a day on the next start.

The page still handles RAW previews, scans, transparent images, inputs with separate files and builds without the library. It can only apply edits whose inputs it has. The app uses the picture embedded in a RAW file. Full RAW development needs a decoder and camera profiles. Object masks need model files and a way to keep the resulting masks with the edits. The app downloads neither when working alone.

## Backup of the phone

Turn it on on the page **This phone** (menu **⋮**). **Rules** say which albums go into which project and whether mobile data may be used. The settings of versions without rules become the first rule. The code is in `mobile/android/…/backup/`:

| File | Task |
| --- | --- |
| `Sender.kt` | Computes checksums, asks the server what is new, sends only that, and goes on after a break. Knows nothing of Android, so that other sources can use it. |
| `BackupRules.kt` | The rules. An album belongs to one of them. |
| `BackupQueue.kt` | Which rule a file belongs to, and whether something is left to do for it |
| `BackupRun.kt` | One run: creates projects, sends, and looks again until nothing is left. Knows nothing of Android either. |
| `BackupState.kt` | Counts for the interface, and why photos wait |
| `AccountBackup.kt` | What one account hears about the files of the phone |
| `BackupSettings.kt` | The rules, and the server and account they count for |
| `BackupLog.kt` | What the server has of each file and said about projects, for each server and account |
| `PhoneMedia.kt` | Photos and albums of the phone. Reads the original files with their place. Keeps the list until Android counts a change (`Remembered.kt`), as 50,000 photos take 10 seconds. |
| `PickedFiles.kt` | Files that the user has picked, until the server has them |
| `BackupWork.kt` | One run with the settings of this phone |
| `BackupWorker.kt`, `BackupTransfer.kt` | How Android starts it |
| `Turn.kt` | Lets only one run send at a time |
| `PhoneLibrary.kt` | What the backup needs of the [local library](#local-library) |
| `GalleryState.kt` | Whether the list of photos of Android can be trusted at the moment |
| `BackupSchedule.kt` | Runs after new photos, every six hours, and when the app opens |
| `CatchUp.kt` | Finds new photos at each start of the process |
| `KeepRunning.kt` | The job that long work holds in the background |

What a rule does with a file depends on what the server has of it:

| The server says | A rule | Copy of a card, or a picked file |
| --- | --- | --- |
| new | sends it into the project | sends it into the project |
| present | puts the photo into the project, without its bytes | the same, as an import |
| in the trash, or deleted | leaves it alone | brings it back, if the import has a project or the file was picked |

- **Projects:** the backup creates a project once for each server and account. If the server does not know it later, the user has deleted it. The photos then go into the library, and the status says `projectGone`. A file whose rule names another project waits again and is only put there.
- **Networks:** a run of `WorkManager` keeps the network that it was planned with. So `backup` sends everything on networks that are not metered, and `backup-mobile` sends only files of rules with mobile data, on any network. If the network becomes metered, `backup` stops after the next part of the file and goes on later. Copies of cards follow the first rule.
- **Wi-Fi without internet:** the usual condition "not metered" of Android also asks for a network in which Android has found the internet (`VALIDATED`). A server at home can be there without it, or behind a filter for names. So `WorkNetwork.FREE` is the same condition without the check, from Android 9 on. Before that, the system always checks it. `backup-mobile` keeps the check. A download follows the rule of the backup: it only begins there if the app knows the server. Work that was planned with another condition gets the new one at the start of the app and stays the same work (`BackupSchedule.giveNetwork`). What runs then goes on.
- **Which server, without the check:** anybody can answer in such a Wi-Fi. So the backup only begins there if the server has a certificate, or if the app knows its key. The app keeps the key when it is connected with the server, or when the interface asks the server for the first time. A server without a key, from an older version, waits for a network that Android has checked. Neither photos nor the login are sent before the server has shown who it is.
- **Mobile data instead:** with a SIM card, Android usually uses mobile data if it finds no internet in the Wi-Fi. The app does not hold on to the Wi-Fi then. `waitsFor` says `wifi-not-used`, and the interface tells the user to stay connected in the settings of Android. This is only tested with simulated networks, as the test phone has no SIM card.
- **Start of the process:** if a new photo starts the process, WorkManager often plans all work anew and cancels the job of the photo. This happens after the app was swiped away, but also after Android ended it. So `ArcivaApplication` compares the newest change of the gallery with the one that the last complete run has seen, and plans a run if there is a newer one. It first waits until WorkManager is done. After **Force stop** in the settings of Android, nothing runs until somebody opens the app.
- **Kept running:** Android freezes an app in the background after about ten seconds, unless one of its jobs runs. WorkManager can also start work without a job, for example when Wi-Fi comes back after Android has ended the app. So every long run in the background, also that of a memory card, holds a job of its own (`KeepRunning.kt`) until it ends, with the same condition for the network. The run begins once the job has started, and stops if Android takes the job away, for example after ten minutes. Then it is planned anew. The numbers of these jobs are below 0: WorkManager counts from 0, and only removes jobs of its own service. The app only asks for a notification service while it is open, or if the user lets it use the battery freely. It does not rely on a service that already runs, for example for a memory card. If it is refused, WorkManager still counts the work as in the foreground, and Android can no longer stop it.
- **A server that is away:** WorkManager doubles the pause after each try, up to five hours. That is right for a server with a problem. But in the Wi-Fi of somebody else, the server is only not there. So the backup and the import of a card then plan their next try after 30 minutes at most (`ServerPause.kt`), and Android can move it to later: the run plans the next one behind itself and ends. That makes 53 tries a day at most, instead of 14. A phone that lies still with its screen off decides by itself: on a Redmi A3 with Android 15, unplugged and with the app in the background, the tries came after 18, 30, 60 and 121 minutes, and a photo waited 108 minutes after the server was back. There, the 30 minutes were never reached. On USB power, with the server away for 70 minutes, the last pause was 34 minutes and a photo waited 16 minutes. Without the limit, it was 58 and 41 minutes. That was one run each, and Android rated the app as active all the time (standby group 10). The app accepts that: it has no service that always runs, and asks for no exception from saving the battery for it. Opening the app is the quick way. Only one next run waits, and turning the backup off or a logout takes it away. If the server answers with an error, WorkManager counts as before. If surely nobody is logged in, a run ends without a question, and the next login starts the backup anew. That Android cannot read the cookies, for example while it updates its WebView, is no logout: the run tries again later. The first question of a run waits 5 seconds for a connection, without the time for the name and TLS. Once connected, each read may take 120 seconds. Who opens the app or taps on "Back up now" ends the pause (`BackupSchedule.endPauses`). There is no try right after a change of the network: Android tells a closed app about a network only once, and at once if one is there already.
- **Long backups:** since Android 14, `run({rule})` starts a transfer of the user (`BackupTransfer.kt`), which goes first. Other work may take 6 hours a day while the app is closed (Android 15). Then it goes on in parts of ten minutes until somebody opens the app.
- **Photos from the phone:** only files of the gallery are sent with `source: "phone"`. Those of a memory card or drive are `not-phone`, see `Card.isRemovable`, and all others `unknown`. Once for each server, the app also names the photos it sent before, if the server knows `photo-source`.
- **Another server or account:** each account has its own rules (`RuleOwners.kt`), and only one backup is on. The interface hears only what belongs to the account that uses the app. Who has no rules yet is offered the albums of the last ones, without their projects. The rules wait until the user confirms them. Only turning the backup on takes it from another account; a change of the own rules never does. Rules from a build that did not note whose they are stay with the account that has the backup. Their projects are in doubt: the next run never creates them, and if this account does not have one, the photos go into its library, and the rule asks for a project.
- **Picked files** wait in the log. Android lets the app read a limited number of them after a restart. The others are copied into the app until they are sent. Those that fail are dropped after a week.
- The login is that of the interface. If it ends, the backup waits for the next login. After each login and logout, a run starts again, also that of a memory card, so that no photo gets into another account.
- If the app is closed, Android gives a run about ten minutes. A long backup goes on in the next one. While the app is open, it runs without a break.
- Without HTTPS, the app asks the server who it is before it sends the login, and again in each other network or after ten minutes (`ServerIdentity.kt`). The key comes from the first answer. If another device has the address, the backup waits and the interface shows a message. After a change of `SECRET_KEY`, choose the server again on the login page.
- The app adds the cookies to its own requests itself (`WebCookies.kt`), after it has checked the server. The plugin of Capacitor for cookies is off (`MainActivity.kt`), as it would add them to every request. It also removed cookies without an end each time the app was opened. Now they stay, such as the login of a proxy. Those of Arciva all have an end.
- Without HTTPS, another device can leave cookies in the app. The first start after the update keeps only those of Arciva (`OldCookies.kt`). The same happens once after each start if the checked server answers 431, as it does if the cookies are too large. While Android has no WebView, such as during its update, the next start tries again.
- **ID and marks of the phone:** if the server knows `phone-ids`, an upload brings the ID that the photo has in the local library, its stars, label and flag in the project of the upload, and whether edits follow. The answer names the ID that counts, and the library follows. An older server gives the ID as before.
- Only the interface sends changes. While some wait, the notification says that the app has to be opened.
- The backup deletes nothing on the phone.

## Photos of the phone in the library

While the backup is on, the library shows photos that wait for it with **On phone**. Tap one to see it, to open it in the gallery, or to back it up now. The code is in `mobile/android/…/phone/`:

| File | Task |
| --- | --- |
| `PhonePictures.kt` | Answers `/_phone/image/<id>` in the WebView with a photo of the phone. Such an address never leaves the device. |
| `PhonePlugin.kt` | Which photos wait, which are on the server, and the question of Android before photos are deleted |
| `SpaceOnPhone.kt` | Asks the server whether it still has each file |

**Free up space** on the page **This phone** deletes photos from the phone that are on the server. It needs Android 11 or later. Each file is read once more right before, and stays if it is not the one that was backed up. Photos also stay if they were changed after the backup, if they are in the trash of the server, or if changes for them wait in the local library. The answer of `free` counts the last ones as `withChanges`. With `deleted: true`, photos also go for which the server answers `deleted`, whatever their age. Those in the trash stay and are counted as `inTrash`. `withDeleted` says before how many these are. Android asks the user about all files that it knows as photos, and `free` deletes the others, such as RAW files copied from a card, only after a yes. `unasked` in `withDeleted` counts the last copies among them. They only go if `free` gets a number in `unasked` that is at least as large, as the interface asks about them itself.

## Local library

The phone keeps photos, projects and changes itself, so that they can be rated and edited before the backup or without a server ([ADR-0018](../architecture/adrs/ADR-0018-local-library.md)). The interface gives the rows their meaning. The app keeps them, and knows the gallery. The code is in `mobile/android/…/library/`:

| File | Task |
| --- | --- |
| `LibraryDatabase.kt` | The file `library.db`, its tables and their upgrades |
| `LibraryStore.kt` | Reads and writes rows, changes the ID of a photo in all tables |
| `Statement.kt` | Which statements of the interface are allowed |
| `GalleryCompare.kt` | Finds the files of the rows in the gallery again. Knows nothing of Android. |
| `LibraryRows.kt` | The rows, and how two of them become one |
| `Library.kt` | Whose library it is, compares it with the gallery, computes checksums |
| `LoginMark.kt` | A mark of the email, to offer a library only to the same login after a change of the server |
| `BackupLibrary.kt` | The library for a run of the backup |
| `LibraryPictures.kt` | Answers `/_phone/library/<id>` |
| `PictureBudget.kt` | Gives priority to the open photo, shares identical preview requests and leaves turns for export |
| `PreviewSpace.kt` | Counts writes to the local preview cache between size checks |
| `LibraryPlugin.kt` | The plugin `ArcivaLibrary` |
| `PageThread.kt` | The threads of plugins, and their questions to the user. A call that comes after its page is gone does nothing. |

Android decodes up to three small previews at a time within a shared allowance. A zoom region, a whole photo or a native export uses the allowance alone. A running export can finish. At most three new foreground jobs can pass a waiting export. Hiding the app drops the memory cache. Closing the page cancels pending previews. It leaves edits and exports alone.

The local preview cache on disk is separate from the projects kept offline. On the first new file after launch and when the estimated size reaches 256 MiB, one background task checks the actual size. If over budget, it makes room down to 224 MiB. The app updates the last use of a local preview on disk at most once per minute.

The other half is in `frontend/src/shared/library/`: it answers the requests of the interface for these photos, merges its lists with those of the server, and sends the changes after the upload. `index.ts` is all that the pages need of it. If a request of the server changes that is in `backend/tests/fixtures/phone_library.json`, a test asks for the same change there ([contract](../../openspec/changes/phone-photos/contract.md#answers-of-the-local-library)).

- **Without a server**, the page asks `state` of `ServerPlugin.kt` whether the user works on this phone alone. The first page offers this choice before it asks for an address. The build without the internet permission opens the library directly and hides the connection form. The local library then answers as the user `this-phone`, and `canDo()` hides what needs a server: every new page, button, menu entry and link that needs a server has to ask it. `withoutServer.test.tsx` in `frontend/src/app/__tests__` opens every page, and the files `press*.test.tsx` beside it press everything on the ones that work without a server, fill in the fields and choose files. They fail if something asks for what only a server has, or links to a page of it. They do not see what needs a RAW file, a second photo or a gesture. `nothingLeavesAPhoneWithoutAServer` in `AppTest.kt` catches every request that wants to leave the app. Each test runs in the wide view and again on a small touch screen through the matching `*Phone.test.tsx` file.
- **The WebView by itself** asks `content-autofill.googleapis.com` how to fill in each new form. `blockNetworkLoads`, `importantForAutofill` and `saveFormData` do not prevent it. So `WayOut.kt` gives the WebView a proxy that is not there while there is no server, and `ServerRequests.kt` holds back the page until that is confirmed. Safe Browsing lets the services of Google Play look up each new address of the page, which no proxy prevents, so it is off without a server. `theWebViewSendsNothingWithoutAServer` counts the bytes that Android books for the app. Tries at the proxy that is not there also count, with 52 bytes each. A WebView before Chromium 73 cannot take such a proxy: the third version of `PROXY_OVERRIDE`, which `androidx.webkit` asks for, is in the source of Chromium from 73 on. It cannot show the interface either, with or without a server: the first script contains `??=`, which needs Chrome 85, and [Vite 7](https://v7.vite.dev/config/build-options) builds for Chrome 107. So for somebody who already works without a server, `ServerRequests.kt` itself shows a page that nothing is lost, with a link to the update. No old WebView was at hand: this was tried with a build that pretends to have one.
- **Statistics of the WebView:** if the user has allowed Android to send usage data, the WebView sends its own for each app. `MetricsOptOut` in the manifest turns that off, with and without a server. [Reports about crashes of the WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview-privacy) stay as the user has set it for the phone. An app cannot turn them off.
- **Remove and delete without a server:** a removed photo keeps its row with the state `removed`, and no backup sends it. `trash` in `PhonePlugin.kt` moves files into the trash of Android, after a question of the system. Their rows become `gone`, so a restored photo has its marks again.
- **The file of the edits** is written and read by `editsFile.ts`, see the [contract](../../openspec/changes/phone-photos/contract.md#file-of-the-edits). It is checked as a whole before anything is written.
- **The log of the phone** can become part of an error report, so the app writes no contents into it. The logging of Capacitor is on by default, also in a release. `setLoggingEnabled(false)` in `MainActivity.kt` turns it off in every build, and with it what the page itself writes with `console`. To debug the page, use `chrome://inspect` with a debug build. Pass an error on with `forLog()`: its message can name a file or an address.
- **New columns and tables:** add a step to `UPGRADES`, and never change an older one. Android 8 brings SQLite 3.18, so `ON CONFLICT … DO UPDATE`, `RETURNING` and window functions are missing there.
- **Nothing half written:** every write is a transaction, and is on the disk before it is confirmed (WAL with `synchronous=FULL`). If the phone is full, the call fails with the code `full`, and the rows stay as they were. A file that SQLite cannot read is put aside as `library.db.broken-…` and not deleted. `status` counts such files in `broken`. Which photos the user has removed is also in `library.db.removed`, so that they are not sent afterwards.
- **Whose library:** `scope` is empty without a server, otherwise it is the public key of the server and the account. A server without a key is known by its address, until it has one. Then the libraries of all accounts of this address move to the key.
- **Statements** come from the interface, and so from a server. They reach only the rows of this file. `ATTACH`, `PRAGMA` and several statements at once are refused with the code `refused`.
- **`refresh`** finds a file by its drive and ID, then by name, size and time, then by its checksum. It reads files only if a photo without a file has the same size, and for 20 seconds at most. `left` says how many are still to be read: call it again. Without a server and without rules, it takes the camera.
- **Nothing is gone** while a permission is missing, a drive is absent, or Android looks for photos. After Android has made its list anew, only the second `refresh` can say that a photo is gone. A photo that left the phone to free up space is `gone` with `onServer = 1`, and `status` does not count it.
- **The same content is one photo.** As soon as the checksums show it, the rows become one: the newer marks win, and all changes stay. The event `photoId` names both IDs.
- **What the server has:** the backup asks in each run about photos that the server does not seem to have, and once a day about all. So photos get the states `trashed` and `deleted`, or are `here` again.
- **Pictures** are kept in the cache of the app, up to 256 MB. 400 stands for a size that does not exist, 404 for a photo without its file, and 415 for a file that Android cannot decode.

## Photos that other apps share

Share photos or videos in the gallery and choose **Arciva**. The app asks where they should go, and imports them like chosen files. The code is in `mobile/android/…/share/`:

| File | Task |
| --- | --- |
| `SharedPhotos.kt` | Copies them at once, because Android lets the app read them only for a while. The copies wait for a week, and are deleted after the import. |
| `SharedFolder.kt` | Keeps the copies of each account apart, and those of a phone without a server. Without Android, so that it can be tested |
| `SharePlugin.kt` | Tells the page about them |

- If the app may read the photos of the phone, they keep the place where they were taken. Otherwise Android removes it.
- A copy belongs to the server and account that were known when it came, and nobody else gets it. This does not depend on deleting it in time. Without a known account, it goes to the next login. Copies of versions before this rule go to the account that is known at the first start after the update, and are deleted if there is none.
- Other apps can send any address. So the app takes only photos and videos, and never files of its own.

## Without a connection

The app keeps the lists and pictures that it gets from the server, and answers with them while the server cannot be reached. A message says so. Edits, stars and labels wait in the outbox of the interface, as in a browser, and are kept in the file of the local library. Everything else needs the server.

**Keep on this phone** in the menu of a project loads all its pictures. Later visits add what is new. Originals stay on the server: editing uses the preview, as always. An export without a connection is made on the phone, without watermarks and contact sheets. If the phone still has the photo as it was backed up, the export has up to 24 megapixels. Otherwise, and for RAW files and photos that were turned in Arciva, it is made from the preview with up to 2048 pixels. The images for social media are always made like that.

| File in `mobile/android/…/offline/` | Task |
| --- | --- |
| `OfflineServer.kt` | Decides whether the server or the phone answers. Only addresses listed there are kept. |
| `AnswerStore.kt` | The kept answers of one account. Pictures of projects that are not kept make place for newer ones after 2 GB, and none is kept when less than 500 MB are free. |
| `OfflinePlugin.kt` | Projects on the phone, login and logout |

- At the start, the list of projects and the library are shown at once with what the phone has kept, while the server is asked. The interface asks for this with the header `X-Arciva-Kept: first`, see `requestKept` in `frontend/src/shared/api/early.ts`. A project waits for the server, because nobody should edit an old state of it.
- If there is no connection and nothing is kept for an address, the answer is a 503 with the header `X-Arciva-Not-Kept`, but only for an account that is logged in. No answer of the server has it. The local library of the interface then shows what the phone has itself, and says with `server_missing` that this is not all, see `offlinePage` in `frontend/src/shared/library/lists.ts`.
- An answer is found again only under the same address. So the server is asked for the same pages of the library as without the phone. What the first page has no room for, because photos of the phone come between, waits in memory for the next one (`Library.rest`).
- A server that has not answered is asked again after 10 seconds, so pages do not wait for it. A proxy that does not reach Arciva counts as no answer.
- Without any network, nobody asks the server, so the app counts it as away at once. Any network ends that, also a Wi-Fi in which Android finds no internet: the app then asks who is logged in, and only an answer takes the message away. A page asks once at its start whether there is a connection, because the app only tells it about changes. Without a server, no connection is missing.
- Without a connection, the interface asks `has` of `OfflinePlugin.kt` which addresses the phone has kept, and marks photos and projects with it, see `frontend/src/shared/photoPlaces.ts`. What counts is the large preview, because a small picture alone is no use when a photo is opened.
- When the server is back, the waiting edits are sent before anything is loaded again. Otherwise the older edits of the server would show for a moment, and the next change would start from them.
- Pictures and lookup tables are asked for only once, because their address names their version. A RAW photo with a camera profile is an exception: the server is asked first, as an update of Arciva may develop it in another way.
- The login of the last session counts. After a logout, nothing is left on the phone, and an answer to an earlier question sets no account, no cookie and is not kept. If the login ends, nothing is shown until the next one, and what is kept stays for this account.
- The app can end in the middle of a logout or while it leaves a server. So the account goes first, and the folders get another name before they are deleted (`Vanish.kt`). The next start deletes what is left, and all folders of other servers and accounts, see `putAway` in `Offline.kt`.
- A logout counts from the tap on. The mark `leaving` is written first, then the last changes are sent, and then the server ends the login. If the app ends before that, the next start finds the mark: it shows nothing of the account, answers 401 to what needs a login, and gives the backup no cookie. The interface ends the login on the server as soon as there is a connection, at the latest before the next login, see `finishLogout` in `AuthContext.tsx`. If the server does not answer while the app is open, the mark goes again, and the account stays.
- Android writes cookies only after some seconds. So the app has them written right after each login and logout.
- A kept answer can be deleted between the look for it and its use. Then it counts as not kept. An exception in `shouldInterceptRequest` would end the app.

## Mobile data

On a metered network, the app is *saving*: lists and changes go through, and a picture that is not on the phone is answered with status 503 at once, without a question to the server. The interface then shows the tiny blurred picture that comes with the list (`assets.placeholder`, a [ThumbHash](https://github.com/evanw/thumbhash)).

| File in `mobile/android/…/data/` | Task |
| --- | --- |
| `MobileData.kt` | Decides between `full`, `saving` and `none`, and counts the month. Without Android, so that it can be tested |
| `Weight.kt` | Knows which addresses of the server are large, and what the user has allowed for a single action |
| `UploadLimits.kt` | Stops work that sends files when the network changes, and counts what was sent |
| `PhoneData.kt` | Asks Android for the network, the Data Saver and the bytes of the app, and keeps the choice of the user |

- **The month** counts all bytes of the app on metered networks, from the numbers of Android. The provider may count differently.
- **The backup** asks for the month before each part of a file. A file that does not fit waits for Wi-Fi.
- **Large files** leave the phone only with a permission: the interface asks the user and calls `permit`, and `ServerRequests.kt` refuses everything else. A new address with files belongs into `backend/tests/fixtures/file_addresses.json` and, if it is large, into `Weight.kt`. Tests fail if one is missing.
- **Downloads and cards** that began on Wi-Fi wait for the next one, unless the user has allowed mobile data for them.
- **The interface** knows the state from `status().data` of the plugin `ArcivaOffline`, and which pictures are here from `has` and `photos`, see `frontend/src/shared/mobileData.ts`. In a browser and with an older app, everything is loaded as before.

## Downloads

With HTTPS, the system loads files of the server (`DownloadManager`), as in a browser. Without HTTPS, the app does it itself, so that it can check the server before each question. The system would start whenever it wants, for example in another network, and send the login to whatever has the address there. The code is in `mobile/android/…/download/`:

| File | Task |
| --- | --- |
| `FileLoader.kt` | Loads a file and goes on where it was. Without Android, so that it can be tested |
| `Download.kt` | The downloads that are not over yet |
| `PartFile.kt` | The file in the folder for downloads. Other apps see it only when it is complete |
| `DownloadWorker.kt` | Runs like a long backup, also while the app is closed, and shows how far it is |
| `Downloads.kt` | Starts and ends them, and takes over those that older versions gave to the system |

- **Going on:** the app asks for the rest with `Range` and `If-Range`. If the server has another version by now, it sends the whole file, and the app begins anew. A project that changes on the way is such a case. After five times, the download ends with a message.
- **Login:** a download belongs to an account. It ends with a logout, with another account and with another server, and leaves nothing. If the app has ended in the middle of the logout, the download gets no login any more, ends, and says so.
- **Refused:** if the server says that there is no such file, the app does not ask again. If it cannot be reached, the app tries for six days, as Android removes incomplete files after a week.
- **After the update** from a version before, the app ends what the system had not completed yet, and begins it anew on Wi-Fi. Android does not say which account began it. So it only does this if somebody is logged in, and the server refuses files of others. If nobody is, a notification says that the download has ended.
- **When it is complete,** the app first notes that and then makes the file visible. If it ends between the two, the next run loads nothing again.
- Without the permission for notifications, a download runs without a sign of it. The app asks for it at the first one.

## Memory cards and drives

Connect the card or drive, open the import, and choose "Memory card or drive". Android then asks for a folder. The root of an SD card cannot be chosen since Android 11, so choose `DCIM`. The code is in `mobile/android/…/card/`:

| File | Task |
| --- | --- |
| `Card.kt` | Photos and videos in all folders of the card |
| `CardWorker.kt` | One import, directly or over the phone |
| `PhoneCopies.kt`, `PhonePlace.kt` | Copies into `DCIM/Arciva/<project>`, and compares each copy with the card |

- **Directly:** the files are read from the card and sent with the `Sender` of the backup.
- **Copied first (Android 10 and later):** the card can be taken out after the copies. The backup sends them later, also if it is off for all other photos, and puts them into the project.
- **What counts as copied:** only a file whose copy is on the phone at this moment. The log of the import names the copy and its state. Without the log, or after a change, the app compares the content. The name and the size are not enough: a card that was used again has the same names, and RAW files of one camera often have the same size.
- **RAW formats that Android does not know:** Android 15 takes only files into `DCIM` that it knows as photos or videos, which is not so for 3FR, CR3, DCR, FFF, IIQ, KDC, MEF, MOS, MRW, ORI, RAW, RWL, SR2, SRF and X3F. `PhonePlace.kt` puts these into `Documents/Arciva/<project>`. To the backup and the server they have the same folder as the others of their import, so that the RAW file and the JPEG of a photo stay one pair. Gallery apps do not show them. After the app was installed again, it does not see those that were not sent yet, because Android shows such files only to the app that wrote them. So the notice about the import says not to remove the app before.
- If the card is pulled out, the import stops, and "Try again" goes on where it was. Nothing on the card is ever changed.
- **Reading files:** open and read them only within `readFile`. Android answers with many kinds of exceptions if a file has disappeared, and there they all become `UnreadableFile`. Keep other code out of it, or a mistake of the app looks like a damaged file. Any other error ends the import with the problem `unexpected`.
- Debug builds have a `TestCard`, because an emulator has no slot for a card. Users do not see it.

## Security

- **Lock:** the settings can lock the app with the fingerprint, the face or the code of the phone. It then asks at the start, and after more than a minute in the background. The overview of open apps shows no photos, and before Android 13 the app allows no screenshots either. Turning the lock on or off needs the same proof. The code is in `mobile/android/…/lock/`. The lock is for others who hold the unlocked phone. It does not encrypt anything itself, because Android does that for all apps.
- **Scripts:** the page has a Content Security Policy, so scripts that somebody smuggles into it do not run. The build writes it into the page (`build.gradle.kts`), because Capacitor loads the first page before the app could add a header.
- **Calls:** the page can only call the plugins that are listed in `MainActivity.kt`. Those that Capacitor brings itself could send photos to any server, or replace the interface.
- **Login:** it is never part of a backup of the phone. How the app recognizes its server without HTTPS stands under [Backup of the phone](#backup-of-the-phone).

## As users of Android expect it

- **Back** closes the menu or dialog that is open, then ends a selection or a crop, and only then goes to the page before. The app asks the page with the event `arciva:back`, see `frontend/src/shared/back.ts`. New dialogs work by themselves if they have `role="dialog"` and close with `Escape`. What a page does besides, it tells with `useBack`.
- **Light and dark** follow the phone, unless the settings of Arciva say otherwise.
- **The size of the text** follows the phone as well. Check new pages with 150 %.

## Get it from GitHub

The workflow `android.yml` builds the app for every pull request that changes it. Open its run and download `arciva-debug-apk`. Each run signs with another key, so remove an older one from the device first.

## Signed app

Android updates an app only if the new version has the same key. So releases need one key for all of them, which only the owner of the repository has:

```bash
keytool -genkeypair -keystore arciva.keystore -storetype PKCS12 -alias arciva \
  -keyalg RSA -keysize 4096 -validity 10000 -dname CN=Arciva
base64 -w0 arciva.keystore | gh secret set ANDROID_KEYSTORE
gh secret set ANDROID_KEYSTORE_PASSWORD
```

Releases from v0.52.0 on are signed with the key that has this SHA-256 fingerprint. `apksigner verify --print-certs arciva-android.apk` shows it without colons:

```text
6F:2A:D5:5B:2F:FA:2F:29:9E:DC:8E:91:75:1C:8A:CA:5D:E7:3C:78:52:21:A1:38:E0:F6:E5:BA:7E:07:B3:AE
```

Keep the file and its password in a safe place outside of the repository. Without them, nobody can update the installed app: users would have to remove it first.

With the two secrets, `android.yml` attaches `arciva-android.apk` to each GitHub release, and its checksum as `arciva-android.apk.sha256`. If it is started by hand, the app is in `arciva-apk`. Without them, it only builds the version for tests.

## Build it

You need JDK 21 and the Android SDK 37 on an x64 computer or a Mac. The build tools of Android do not run on a Raspberry Pi.

```bash
pnpm --filter ./frontend build
cd mobile/android
./renderer/build.sh
./gradlew assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
```

The renderer needs stable Rust with rustup and an NDK from r28 on. Set `ANDROID_NDK_HOME` to its folder. The two 64-bit libraries are aligned for phones with memory pages of 16 KB, and the script fails if they are not. Run its script after a clean or a change to the renderer. A debug build can omit the script to exercise the WebAssembly fallback. The device tests expect the native library.

For an installation without the internet permission, build `./gradlew assembleLocalOnly` with the same signing settings as for a release. The package `io.github.jome92.arciva.local` can be installed alongside Arciva. The Android workflow checks the permissions of this APK and the four copies of the renderer and keeps it as `arciva-local-only-apk` for tests. The test key changes with each run.

`adb` also works on a Raspberry Pi, with an app from GitHub.

## Checks

```bash
./gradlew lintDebug testDebugUnitTest
./gradlew connectedDebugAndroidTest   # needs a device or an emulator
```

The tests of the whole app wait up to 3 minutes for a network that is not metered and that Android has checked, because Android begins no backup without one. Without such a network they fail, and do not count as skipped. After a failed test, the state of the network, the planned jobs and the log are in `app/build/outputs/connected_android_test_additional_output`, in CI in the artifact `reports`. See `CheckedNetwork.kt`.

`quiet-log.sh PACKAGE` starts an installed app and fails if it writes into the log what its page asks and says. CI runs it with the build without the internet permission, which is made like a release. After a change to it, also run it with an app up to 0.56.0, where it has to fail.

**On a real phone, before each version:** Safe Browsing asks through the services of Google Play. It is not known whether those of the emulator in CI do so, so `theWebViewSendsNothingWithoutAServer` could pass there although something is sent. Run it on a phone with Google Play and the internet, along with the two others:

```bash
T=io.github.jome92.arciva.AppTest
./gradlew connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=\
$T#theWebViewSendsNothingWithoutAServer,$T#nothingLeavesAPhoneWithoutAServer,$T#linksLeaveThePageToTheBrowserOfThePhone
```

Do not use a phone with your own Arciva: the tests change its settings, and Gradle removes the app with its data afterwards.
