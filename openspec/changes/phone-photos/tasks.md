Each part can be released on its own. Parts 1 to 5 need no AI.

## 1. Origin and filter
- [ ] 1.1 Columns `assets.origin` and its index, in `models.py` and `ADDED_COLUMNS`
- [ ] 1.2 Uploads take `origin` and `album`. A file that is already there keeps its origin
- [ ] 1.3 The backup of the app sends both for photos of the gallery, not for cards, shared photos or picked files
- [ ] 1.4 Request that marks photos from before by their checksums. The app sends its log once
- [ ] 1.5 Filter "Origin" in library, map, smart albums, projects and all searches. Named in the row of active filters
- [ ] 1.6 Sign on the tile, "From: Phone" in the details, words for the search
- [ ] 1.7 Set and remove by hand for selected photos, with undo
- [ ] 1.8 Tests: second account, RAW and JPEG, older server, library with 300,000 photos
- [ ] 1.9 User guide and specifications

## 2. Rules for the backup
- [ ] 2.1 `BackupSettings`: list of rules. The settings of today become the first one
- [ ] 2.2 `BackupWorker`: each file knows its rule and so its project. Create a missing project, pause a rule whose project was deleted
- [ ] 2.3 `BackupSchedule`: plan by the rules, send on a metered network only what its rule allows
- [ ] 2.4 Interface: rules with albums, project, network and "only new photos from today"
- [ ] 2.5 "Photos of this phone" in the menu of a project and when one is created
- [ ] 2.6 Tests: two rules with different networks, change of the network during a file, album moved to another rule, other account
- [ ] 2.7 "From this device" uses the queue of the backup
- [ ] 2.8 Checked on the Redmi A3: Wi-Fi off and on, app closed, a day with mobile data only

## 3. State of the backup
- [ ] 3.1 `BackupLog` keeps the rule and the time of each file
- [ ] 3.2 Page "This phone" with the state per rule, reasons for waiting, failed photos, space
- [ ] 3.3 Tiles say "Waits for Wi-Fi"
- [ ] 3.4 The settings lead to the page instead of showing the backup

## 4. On the way
- [ ] 4.1 Measure the sizes of the pictures of 1,000 photos, and the size of the lists. Correct the table in design.md
- [ ] 4.2 `assets.placeholder`, made at the import and for photos from before, part of the lists with a default for older servers
- [ ] 4.3 The app knows whether the network is metered, also with the "Data Saver" of Android
- [ ] 4.4 `OfflineServer`: state Saving, which lets changes and lists through and answers pictures from the phone
- [ ] 4.5 Choice for mobile data, counter of the month, fall back at the limit
- [ ] 4.6 Blurred tiles with a cloud, the row above the photos, "Load" with the megabytes, filter "Only on this phone", counts in the list of projects
- [ ] 4.7 An opened photo starts with 1024 px in Saving. "Keep small" for projects
- [ ] 4.8 Photos of the phone get their ID on the phone, and the upload brings it
- [ ] 4.9 Rate, edit and put into projects before the backup. Changes follow after the original
- [ ] 4.10 "Free up space" leaves photos whose changes wait. "This phone" says how many changes wait
- [ ] 4.11 Decide open question 6. If yes: announce photos with a small picture, and the state "Original still on the phone" on all devices
- [ ] 4.12 Tests: change of the network during work, limit reached, older server, second account, photo deleted in the gallery before its backup, restart with waiting changes
- [ ] 4.13 Checked on the Redmi A3 with a SIM card: a day on mobile data, megabytes compared with the counter of Android

## 5. Kinds
- [ ] 5.1 Measure with test photos whether the model of the look tells document, note and photo apart. Write the result into design.md
- [ ] 5.2 Columns `assets.kind` and `kind_by`
- [ ] 5.3 Rules at the import: screenshot, received
- [ ] 5.4 Model of the look after the recognition, if 5.1 allows it. Photos from before by request
- [ ] 5.5 Filter and search words for kinds, change by hand

## 6. Suggested deletions
- [ ] 6.1 Consent for phone photos, and the choice to leave out screenshots and documents
- [ ] 6.2 The analysis answers kind, number and reason for phone photos. Measure the limit with test photos
- [ ] 6.3 `photo_analyses.discard`, suggestion in the answers of the API with a default for older servers
- [ ] 6.4 Suggested X on tiles and in the large view, the reason at the photo, "Keep"
- [ ] 6.5 Never for documents except accident and copy, never for named people, never for other origins
- [ ] 6.6 Phone photos wait behind other photos, newest first
- [ ] 6.7 View "Sort out" with groups, sizes and the existing selection
- [ ] 6.8 On a phone: one by one with a swipe
- [ ] 6.9 The assistant can answer why a photo has a suggestion
- [ ] 6.10 Tests: second account, RAW and JPEG, rated photo loses the suggestion, trash and undo

## 7. Delete from the phone
- [ ] 7.1 Decide open question 3
- [ ] 7.2 "Also what I deleted in Arciva" in "Free up space", for Android
- [ ] 7.3 Checked on the Redmi A3

## 8. Later
- [ ] 8.1 The same rules, state and deletion for the iPhone
