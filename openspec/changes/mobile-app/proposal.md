## Why

Photos are taken on phones, and events arrive there on memory cards. Today a phone reaches Arciva only through the browser: nothing is imported in the background, nothing works without the server, and a file is always sent before Arciva notices that it is already there. For an event with 90 GB, and the same files from a computer later, this is hardly usable.

## What Changes

- An app for Android, later for iPhone, shows the photos of the phone and of the server in one timeline. It works without a connection and backs up photos in the background.
- The app is the existing interface in Capacitor. Work in the background, access to photos and USB drives is written in Kotlin. Rendering and synchronisation are Rust, the same on all devices.
- Devices ask with checksums what the server already has. They send only the rest, and do not bring back what the user deleted.
- Uploads continue where they broke off, also after a restart of the server.
- Changes on several devices are merged. If two devices changed the same edits, the later one wins and the other one is kept as a version.
- Later steps bring posts for social media, collages, slideshows and photo books.

## Order

Every step is of use without the ones after it.

1. Server: known files, uploads that continue
2. Collages and posts in the web app, on a common format for drafts
3. Android: photos of the phone, pairing, backup
4. Android: offline, memory cards, synchronisation
5. Slideshows with photos and videos
6. Photo books, selection by clients
7. iPhone
8. Stores

## Impact

- New capabilities: mobile-app, creations
- Changed capabilities: photo-import, photo-trash
- New tables: known_files, uploads, creations
- Affected code: uploads, merging of duplicates, trash, worker

## Limits

- Pictures of the phone's own gallery stay under its control. The app asks the system before it deletes them.
- Copies that were merged by an earlier version, and photos deleted by it, are not known. Such a file is sent once more.
