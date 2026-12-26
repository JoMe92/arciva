## 1. Server
- [x] 1.1 Ask with checksums what is new, present, in the trash or deleted
- [x] 1.2 Remember merged and deleted files
- [x] 1.3 Uploads continue after a break and after a restart
- [x] 1.4 The import in the browser skips files that are already there (over HTTPS, up to 100 MB)

## 2. Drafts, collages and posts in the web app
- [x] 2.1 Format, table and API for drafts, with final positions so that no device has to calculate a layout
- [x] 2.2 Export of drafts as image and PDF
- [x] 2.3 Collage with white space and exact positions
- [x] 2.4 Posts with the formats of the networks

## 3. Android: photos of the phone
- [ ] 3.1 Test on a device: a grid with 50,000 photos, and a film with a transition
- [ ] 3.2 App with pairing
  - [x] App for Android with the existing interface, connection with a server, sharing and saving
  - [ ] Checked on a device
- [ ] 3.3 Backup in the background
  - [x] Choice of albums, only what the server does not know, goes on after a break
  - [ ] Checked on a device for a few days, with the app closed
- [ ] 3.4 One timeline
  - [x] The library shows photos of the phone that wait for the backup
  - [ ] Checked on a device with many photos

- [x] 3.5 Lock with the fingerprint or the code, and limits for the page

- [x] 3.6 Photos that other apps share

## 4. Android: offline
- [x] 4.0 Rendering without Python: not needed as packages of their own, because the interface already renders with the same Rust code as WebAssembly
- [ ] 4.1 Memory cards and drives
  - [x] Import directly, or copied to the phone and compared first
  - [ ] Checked on a device with a card and a drive
- [x] 4.2 Synchronisation
  - [x] Server: changes of a device are merged, nothing gets lost
  - [x] Interface: late changes are sent with what they were based on
  - [x] App: show and edit without a connection what was seen before, or is kept on the phone
- [x] 4.3 Edit and export without a connection
  - [x] From the previews, with up to 2048 px
  - [x] In full size from originals on the phone, up to 24 megapixels. RAW files need the server.
- [ ] 4.4 Free up space
  - [x] Deletes what the server has, after it has confirmed each file
  - [ ] Checked on a device

## 5. Later
- [x] 5.1 Slideshows
  - [x] Films of photos and texts, with transitions
  - [x] Music and videos in films
- [x] 5.2 Photo books, selection by clients
  - [x] Visitors of a gallery choose photos and write notes
  - [x] Photo books: cover, pages, overview, extra paper for the print shop
- [ ] 5.3 iPhone
  - [x] App with the existing interface, connection with a server, sharing and saving
  - [x] Backup, photos of the phone, free space
  - [ ] The films of Live Photos, and photos as they were edited on the iPhone
  - [x] Work without a connection
  - [x] Cards and drives
  - [x] Lock with Face ID, Touch ID or the code, and limits for the page
  - [ ] Checked on a device
- [ ] 5.4 Stores
  - [x] Signed app for Android with each GitHub release
  - [x] Key of the owner
  - [ ] F-Droid or Google Play
