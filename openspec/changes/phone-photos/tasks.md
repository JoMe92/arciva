Each part can be released on its own. Parts 1 to 7 need no AI. Parts 4 and 5 need no server, apart from the tasks about uploads and about photos of a server: 4.7, 4.8, 4.16, 4.19, 4.20, 4.22, 4.24, 4.25, 5.7 and 5.10.

## 0. Before the first part
- [x] 0.1 Check the concept against app, server and interface, and for ways to lose data, with a second look at every finding

## 1. Origin and filter
- [x] 1.1 Columns `assets.source`, `assets.kind` and `assets.kind_by` in `models.py` and `ADDED_COLUMNS`. Kinds stay empty until part 7. `source` and `kind` in the indexes of the lists, and in the rows that Rust builds
- [x] 1.2 Uploads take `source`, and the album in `folder` as today. A file that is already there keeps its source
- [x] 1.3 The backup of the app sends `source` for photos of the gallery, not for cards, shared photos or picked files
- [x] 1.4 Request that marks photos from before by ID and checksum. The app sends, once for each server, what it began to upload itself
- [x] 1.11 The server says what it can do, and the interface hides the rest
- [x] 1.5 Filter `source` beside `origin`, in library, map, facets, smart albums, similar photos, projects and all searches. Named in the row of active filters. Only sent to a server that knows it
- [x] 1.10 The archive of a project carries source, kind and who set the kind
- [x] 1.6 Sign on the tile, "From: Phone" in the details, words for the search
- [x] 1.7 Set and remove by hand for selected photos, with undo
- [x] 1.8 Tests: second account, RAW and JPEG, older server, library with 300,000 photos
- [x] 1.9 User guide and specifications

## 2. Rules for the backup
- [x] 2.1 `BackupSettings`: list of rules. The settings of today become the first one
- [x] 2.2 `BackupWorker`: each file knows its rule and so its project. Create a missing project. A rule whose project was deleted sends into the library and asks for a project
- [x] 2.3 `BackupSchedule`: plan by the rules, send on a metered network only what its rule allows
- [x] 2.4 Interface: rules with albums, project, network and "only new photos from today"
- [x] 2.5 "Photos of this phone" in the menu of a project and when one is created
- [x] 2.9 `Sender`: a rule sends new files, puts present ones into the project without their bytes, and leaves trashed and deleted ones
- [x] 2.10 Two runs, `backup` and `backup-mobile`. The rule remembers that its project was created
- [x] 2.11 The first backup of a rule as a transfer that the user started, on Android 14 and later. Stop in time at the limit of 6 hours
- [x] 2.12 A rule counts for photos the server already has. The log keeps the project and where a file came from
- [x] 2.13 A rule without a project only backs up. A deleted project: photos into the library, the rule asks for a project
- [x] 2.14 `from` compares the time a file came to the phone. "This phone" counts what a rule leaves out
- [x] 2.15 What a server confirmed is kept per server and account. Rules are "not connected" without one
- [x] 2.6 Tests: photo deleted for good with an empty log and a rule with a project, two rules with different networks, change of the network during a file, album moved to another rule, other account
- [x] 2.7 "From this device" uses the queue of the backup
- [ ] 2.8 Checked on the Redmi A3: Wi-Fi off and on, app closed, a day with mobile data only
  - Done on 2026-12-26 with generated photos and a test server: Wi-Fi off and on, app closed, restart of the phone, server out of reach, a metered Wi-Fi in place of mobile data, file over the limit, deleted photo, deleted project, second account, new installation, the picker
  - Open: a day with mobile data only (the phone has no SIM card), and a first backup of more than 6 hours
- [x] 2.16 Wi-Fi in which Android finds no internet: the backup begins if the server is known, and the app says why photos wait
- [x] 2.17 Checked on the finished app: starts in an hour in a Wi-Fi without the server, compared with the version before
  - Measured on 2026-12-28 on the Redmi A3 with Android 15, for 62 minutes each: Wi-Fi without the check of Android, server not there, one photo waits, screen off, without power as far as the apps know. v0.55.1: no try of the backup. With 2.16: 4 tries. Its jobs, with the one that notices new photos, took 1.2 seconds in all. The use of the battery itself was not measured
  - Then the server was back, still without that check: two photos were sent in the background, unchanged. That took 8 minutes, as the pause after each failed try gets longer
- [ ] 2.18 Checked on the Redmi A3 with a SIM card, together with 6.10: Android uses mobile data instead of a Wi-Fi without internet, and the app says so
- [x] 2.19 A server that is not there: the pause of the backup and of the import of a card is 30 minutes at most, and opening the app ends it
- [x] 2.20 Checked on the Redmi A3: how long photos wait once the server is back. Unplugged, screen off, lying still: 108 minutes, as Android only let the app run in its own windows, 18 to 121 minutes apart. The pause of 30 minutes was never reached there. On USB power, one run each: 16 minutes with the limit, 41 without

## 3. State of the backup
- [x] 3.1 `BackupLog` keeps the rule and the time of each file
- [x] 3.2 Page "This phone" with the state per rule, reasons for waiting, failed photos, files that are too large for the server, the number of photos no rule covers, space
- [x] 3.3 Tiles say "Waits for Wi-Fi"
- [x] 3.4 The settings lead to the page instead of showing the backup

## 4. The local library
- [x] 4.1 Decision record for the local library, and what changes in ADR-0012
- [x] 4.2 Move the calls of `fetch` outside `shared/api/` into it
- [x] 4.4 Plugin that keeps rows in a SQLite file of the app, for Android. Survives a full phone and a restart in the middle of a write
- [x] 4.5 Local library: photos of the chosen albums with an ID from the phone, their stars, flags, labels and edits
- [x] 4.6 Photos of the phone open in the large view and in the editor, with pictures from the app. Editing needs Android 10 or later, and older phones say so
- [x] 4.7 Projects on the phone, and photos of the phone in projects of the server
- [x] 4.8 The upload brings the ID of the phone. Changes follow after the original, and are merged if the server had the file
- [x] 4.9 "Free up space" leaves photos whose changes wait. "This phone" says how many changes wait, and the notification of the backup says that changes wait
- [x] 4.10 The same tests ask the local library and the real server, and compare the answers
- [x] 4.13 A row finds its file again after a move, a rebuilt list of media and on a new phone. It gets its checksum at the latest with its first change
  - On the Redmi A3: photos renamed and moved to another album, with and without a rule. A rebuilt list of media and a new phone only in tests
- [x] 4.14 Address for the decoded photo of the gallery, up to the limit of pixels, also for HEIC
- [x] 4.15 Films in the local library: rated and flagged, opened in the gallery
- [x] 4.16 The ID of the phone as a wish: the answer names the ID that counts, the local library follows in one step and tells the interface. Same ID again, ID of another account, two rows with the same content
- [x] 4.17 A file whose content changed gets a new row and ID, and the app asks about its edits
- [x] 4.18 All waiting changes in the SQLite file, per server and account. The update carries the old ones over first
- [x] 4.19 The upload carries stars, flag, label and "edits follow". The server keeps `assets.edits_pending` and clears it when the first edits arrive
- [x] 4.20 The requests of the first step, about 30, and what is hidden. Lists of server and phone merged, with tests for a filtered list and for pages across both
- [x] 4.21 "Photos that are gone" on "This phone". Nothing is dropped by time
- [x] 4.22 States "In the trash of Arciva" and "Deleted in Arciva" for photos of the phone
- [x] 4.23 The library remembers server and account. Another server: empty library, or take over with new IDs. Another account: empty library
- [x] 4.26 Two people with one phone who both move to another server: each is only offered the library of the same email. One of another email only after its user names it, and without a hint whether there is one
- [x] 4.24 After the upload, the interface puts a photo into every project it has on the phone, and sends the changes of each project
- [x] 4.25 Changes of a photo whose project was deleted wait on the phone, and "gone" drops none of them
- [x] 4.11 Tests: restart with waiting changes, photo deleted or moved in the gallery, same file from a computer, second account
- [x] 4.12 Checked on the Redmi A3 with 50,000 photos in the gallery
  - Android 15, generated photos, 2026-12-27. Saving a rule takes 0.6 to 0.9 s (41 to 45 s before), and the photos of a new rule for all 50,000 are there after 33 s. The state of the backup is there after 0.3 s (10 to 20 s before)
  - Scrolling: 17 ms per frame in the median, 50 ms at the 95th percentile. After a jump, all pictures are there after 2.3 to 2.8 s
  - Not tried: other versions of Android, RAW files other than DNG, mobile data

## 5. Without a server
- [x] 5.1 First page with "Use on this phone". Without a server, the interface has the address `arciva.invalid`. When one is connected, the address changes, and settings of the interface are carried over
- [x] 5.2 Try the RAW files of phones: what Android shows of them. Write the result into design.md
- [x] 5.3 Timeline, filters by stars, flags, labels and date, saved looks, export and share, all from the local library. The app makes the project "Phone photos", and one that nobody has touched does not count as own work when a server is connected (`hasNews`), with a test
- [x] 5.15 Screenshots by their album, without a server
- [x] 5.4 Memory cards without a server: copied to the phone, into a project of the phone
- [x] 5.5 Remove from Arciva, and delete from the phone as a second question. Take photos out of a project and delete projects. With tests: the next look at the gallery neither puts a photo back nor makes a project again, also after a login. Deleting from the phone only uses the trash of Android with its own question, and is not offered before Android 11
- [x] 5.21 An import of a shared photo waits for the first look at the whole gallery, about half a minute with 53,000 files on a slow phone. The page "Import" says that it is still working. Every later import takes about a second there, as it does not look at the whole gallery again
- [x] 5.22 Photos that the user has removed stay removed if the file of the library breaks, for each library on its own, also after a login has taken it over. Whoever has removed nothing notices nothing
- [x] 5.12 Pictures of the gallery, the list of photos, the log, card copies and shared photos work with the owner "this phone"
- [x] 5.16 Photos that other apps share without a server belong to the phone. They never go by themselves to an account that logs in later, with a test. Before the button of 5.1
- [x] 5.13 Only selected photos allowed: show these, offer to allow all
- [x] 5.18 The date of photos for which Android has none: many cameras write no time zone, and a copy from a card or another app then counts as taken at the time of the copy. The app reads it from the file, before the button of 5.1. A library of 0.55.1 stays as it is, and nothing is sent again
- [ ] 5.20 The date of films on the server: the app sends the local time of a film with its distance to UTC, of the time zone on that day. It only counts instead of `QuickTime:CreateDate`: a correction by the user and a local time in the file go first. Without a date, for 1904, 1970 or the future, or more than a day from `CreateDate`, all stays as it is. It has a name in `features.py`, so that the app sends it only to a server that knows it. Films that are there already do not change without a word. Tests for half past midnight in summer and winter, a second account and an older server. Not needed for the next version
- [x] 5.6 Everything that needs a server is hidden or says so. Tests open each page and count every request that wants to leave the phone
- [x] 5.7 "Connect with a server": login, the library gets the account, rules of the backup, projects and changes follow. Settings of the interface move along, with a test for new keys. The app is killed at each step of the change of address. A failed login leads back to the phone alone
- [x] 5.8 Logout asks what happens with the library of the phone. The app still knows from before the connection that it was used without a server (`alone`), and would open the library of the phone at once after the server is left. That must not get around the answer: with "Keep locked", nothing of the account is shown there, with a test
- [x] 5.17 Try on the phone before the button of 5.1: a logout without a connection, a login that has expired, and "Open on this phone" for an account with very many projects
- [x] 5.9 Save the edits as a file and read them again. Offered at the first edit and from time to time
- [x] 5.14 The interface without an account: the user "this phone", changes and imports without a login
- [x] 5.19 An app that is newer than its server sends no edits that this server would lose, on any way, and says so. On the phone with a server of version 0.55
- [ ] 5.10 Tests: a week without a server and then one, a server that already has half of the photos, two phones into one account. The next test of an update also has a cold start with a server, with and without a connection, because the rules for requests hold from the first page on now
- [x] 5.11 User guide: both ways to start, and what each can do

## 6. On the way
- [x] 6.1 Measure the sizes of the pictures (of 243 free photos instead of 1,000), and the size of the lists. Correct the table in design.md
- [x] 6.2 `assets.placeholder`, made at the import and for photos from before, in the index of `assets`, part of the lists with a default for older servers
- [x] 6.3 The app knows whether the network is metered, also with the "Data Saver" of Android
- [x] 6.4 `OfflineServer`: state Saving, which lets changes and lists through and answers pictures from the phone
- [x] 6.5 Choice for mobile data. The app counts as it goes and corrects with the numbers of Android. Limit before each part of a file, and no file that does not fit into the month
- [x] 6.13 Mobile data allowed for a while: "for 15 minutes" or "for this project", counted for the month
- [x] 6.12 Call and event of the app: which sizes of which photos are on the phone
- [x] 6.11 The interface asks the app before an upload by hand, a film or a download
- [x] 6.6 Blurred tiles with a cloud, the row above the photos, "Load" with the megabytes, filter "With a picture on this phone", counts in the list of projects
- [x] 6.7 An opened photo starts with 1024 px in Saving. "Keep small" for projects
- [x] 6.9 Tests: change of the network during work, limit reached, older server, second account
- [x] 6.14 Without HTTPS, the app loads files of the server itself and checks the server before each question. Takes over open downloads of older versions, and removes foreign cookies once
- [ ] 6.16 Without a connection, the library and the projects show every photo whose file is on the phone, also after new photos were taken or sent since the list was kept, or if nothing was kept. Their numbers say so. Tests: errors of the server, another account. Checked on the Redmi A3
- [ ] 6.15 Checked on the Redmi A3: a whole project with the app closed, interrupted and changed on the way, cancelled, logout, downloads from before the update, foreign cookies
- [ ] 6.10 Checked on the Redmi A3 with a SIM card: a day on mobile data, megabytes compared with the counter of Android. Until then checked with a metered Wi-Fi

## 7. Kinds
- [x] 7.1 Measure with test photos whether the model of the look tells document, note and photo apart. Write the result into design.md
- [x] 7.3 Rules at the import: screenshot, received
- [x] 7.4 Model of the look after the recognition, if 7.1 allows it. Photos from before by request
- [x] 7.5 Filter and search words for kinds, change by hand

## 8. Suggested deletions
- [x] 8.1 Consent for phone photos as a setting of the account on the server, checked wherever photos are sent to the AI. A photo waits until its kind is known
- [x] 8.12 The app asks once about the AI for phone photos, at the first rule of a backup, and sets the setting of the account
- [x] 8.13 Descriptions count like the photo: search, service for texts, assistant and its earlier messages
- [x] 8.14 The app says for each file where it comes from. What an earlier app sends, or has sent, is of unknown origin
- [x] 8.15 The two files of a Pixel are one shot, and a RAW file waits for a JPEG file that was not read yet
- [x] 8.16 After an update, the app asks if there is a rule and no answer. An answer that got lost does not leave a "yes" behind
- [x] 8.11 `assets.keep`, for both files of a pair, untouched by analyses, and carried by the archive of a project
- [x] 8.2 The analysis answers kind, number and reason for phone photos. Measure the limit with test photos (measured with free and generated photos)
- [x] 8.3 `photo_analyses.discard`, suggestion in the answers of the API with a default for older servers
- [x] 8.4 Suggested X on tiles and in the large view, the reason at the photo, "Keep"
- [x] 8.5 Never for documents except accident, never for named people or, without their recognition, for photos with a person, never for other origins, never while edits follow
- [x] 8.6 Phone photos wait behind other photos, newest first
- [x] 8.7 View "Sort out" with groups, sizes and the existing selection
- [x] 8.8 On a phone: one by one with a swipe
- [x] 8.9 The assistant can answer why a photo has a suggestion
- [x] 8.10 Tests: second account, RAW and JPEG, rated photo loses the suggestion, no suggestion until the edits that follow have arrived, trash and undo

## 9. Delete from the phone
- [x] 9.2 "Also what I deleted in Arciva" in "Free up space", for Android
- [x] 9.3 Checked on the Redmi A3

## 10. Later
- [ ] 10.2 Android: read only what is new in the gallery for the queue of the backup, too. With 50,000 photos, reading all of them takes 16.5 s of each run of the closed app, and the comparison with the library 7.6 s (profile on the Redmi A3, 2026-12-27)
- [ ] 10.3 Android: the login is lost if the app is killed within about 30 seconds after it, as the browser of Android writes cookies to the drive late. Try `CookieManager.flush()` after the login
- [ ] 10.4 Mobile data, small gaps: what the app uses while it is closed counts for the network of the last look; a change of the time zone can move the change of the month; a short loss of the network ends "for 15 minutes"
- [ ] 10.5 In Saving, covers of projects, similar photos, people and small pictures in dialogs have no blurred picture yet
- [ ] 10.6 Going back to a list of 1,500 projects takes 8 s on the Redmi A3 without a server and 9.5 s with one. In both cases the time goes into drawing all cards at once, not into asking for them (measured 2026-12-29)
- [ ] 10.1 The same rules, state, local library and deletion for the iPhone
