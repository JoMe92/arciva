## ADDED Requirements

### Requirement: One timeline
While the backup is on, the library SHALL show the photos of the chosen albums and those of the server in one timeline, each photo once, and SHALL mark those that are only on the phone.

#### Scenario: New photo without a connection
- **WHEN** a user takes a photo and opens the library before the backup
- **THEN** the photo is at its place in the timeline, marked as only on the phone, and can be opened

#### Scenario: Photo in both places
- **WHEN** a photo of the phone is also on the server
- **THEN** it is shown once, as a photo of the server

#### Scenario: Filters and other views
- **WHEN** a user filters the library, or selects photos for an action of the server
- **THEN** photos that are only on the phone are left out

### Requirement: Space on the phone
The app SHALL delete photos from the phone that are on the server, only if the user asks for it. Right before, the server SHALL confirm with the checksum that it still has each file.

#### Scenario: Photos of the last months stay
- **WHEN** a user frees up space with photos older than 30 days
- **THEN** the app says how many there are and how much space they take, Android asks once more, and newer photos stay

#### Scenario: Photo is not on the server any more
- **WHEN** a photo was backed up, but is in the trash of the server or deleted there
- **THEN** it stays on the phone, and the app says so

#### Scenario: Photo was changed on the phone
- **WHEN** another app changed a photo after the backup
- **THEN** it stays until the new version is backed up

#### Scenario: Photo with a RAW file
- **WHEN** a photo of an iPhone has a RAW file, and the server has only one of both files
- **THEN** the photo stays on the phone

#### Scenario: Server has only a part
- **WHEN** a photo of an iPhone is a Live Photo, belongs to a burst, or was edited in the app of Apple
- **THEN** it stays on the phone, and the app says so before

#### Scenario: Server does not answer
- **WHEN** the server cannot be reached
- **THEN** nothing is deleted

### Requirement: Connection with a server
The app SHALL ask for the address of a server before the login, and SHALL send a password over HTTP only if the user typed `http://` or if the server is in a home network.

#### Scenario: Address without a scheme
- **WHEN** a user enters `raspberrypi:8000`
- **THEN** the app tries HTTPS first, then HTTP, and shows the login of the server

#### Scenario: Server in the internet without HTTPS
- **WHEN** a user enters `photos.example.com`, and nothing answers there to HTTPS
- **THEN** the app does not try HTTP, and says that no server answers

#### Scenario: Another server
- **WHEN** a user chooses to change the server on the login page
- **THEN** the app asks for the address again, and nothing on the old server changes

### Requirement: Exported files
The app SHALL share exported files with other apps, and SHALL save images and films in the gallery of the phone.

#### Scenario: Collage for a post
- **WHEN** a user exports a collage and chooses to share it
- **THEN** the share sheet of the system opens with the image

### Requirement: Backup in the background
The app SHALL send new photos and videos of the chosen albums to the server while it is closed, and SHALL continue after a break without sending a file twice.

#### Scenario: Connection changes
- **WHEN** the phone leaves the network during a backup and comes back later
- **THEN** the backup continues, and every file is on the server exactly once

#### Scenario: Deleted on the server
- **WHEN** a photo was deleted for good on the server and is still on the phone
- **THEN** the backup does not bring it back

#### Scenario: Turned on for the first time
- **WHEN** a user turns the backup on and allows the access to the photos
- **THEN** the photos of the camera are sent, and the user can add other albums

#### Scenario: Only some photos are allowed
- **WHEN** a user lets the app see only selected photos
- **THEN** the backup stays off, and the app says what is missing

#### Scenario: Place of a photo
- **WHEN** a photo contains the place where it was taken
- **THEN** the server gets the file unchanged, with the place

#### Scenario: Mobile data
- **WHEN** the phone has only mobile data, and the user has not allowed it
- **THEN** the backup waits for another network

#### Scenario: Another account or server
- **WHEN** somebody else logs in on the phone, or the app is connected with another server
- **THEN** no photos are sent until the backup is turned on again

#### Scenario: Login changes during a run
- **WHEN** a user logs out while photos are being sent, and somebody else logs in
- **THEN** the run ends, and no photo of the first user gets into the other account

#### Scenario: Server is still busy with the first part
- **WHEN** the connection is back before the server has noticed the break
- **THEN** the backup tries this file again later, and does not count it as failed

#### Scenario: One file cannot be sent
- **WHEN** a file is too large for the server or cannot be read
- **THEN** the other files are sent, and the settings name the file and the reason

### Requirement: Memory cards and drives
The app SHALL import photos and videos from a folder of a connected memory card or drive, into the library or a project. The user SHALL be able to have them copied to the phone first. Each copy SHALL be compared with the card. Nothing on the card SHALL be changed.

#### Scenario: Card without a connection
- **WHEN** a user copies a card to the phone for a new project while no server can be reached
- **THEN** the card can be taken out after the copies, and the photos arrive in the project once the backup reaches the server

#### Scenario: RAW format that the phone does not know
- **WHEN** a card with CR3 files and JPEGs is copied to a phone with Android 15
- **THEN** each file is on the phone with its name, extension and content unchanged, also if the folder has a file with this name
- **AND** the backup sends all of them, as RAW files and with the same folder as the JPEGs
- **AND** a file that the phone does not accept is named with this reason, and "Try again" copies only what is missing
- **AND** as long as a file is missing, the app does not count it as copied, warns of erasing the card, and does not say that the card can be taken out. This also holds for files that are sent directly from the card

#### Scenario: Card that was used again
- **WHEN** a card has other photos with the names and sizes of an earlier import, and is copied into the same project
- **THEN** the photos of both imports are on the phone, and none of them is taken for the other

#### Scenario: Copies deleted before they were sent
- **WHEN** the user deletes copies in the gallery and imports the same card again
- **THEN** they are copied again, and only what is on the phone counts as copied

#### Scenario: Card is pulled out
- **WHEN** the card is pulled out during the import, between two files or in the middle of one, or is not there when the import starts
- **THEN** the import stops with one message about the card, and "Try again" goes on with the missing files once it is connected again

#### Scenario: A file disappears during the import
- **WHEN** a file of the card, or a photo that the backup sends, cannot be opened any more
- **THEN** the import or the backup goes on with the others, and names the file as one that cannot be read

#### Scenario: Error that nobody expected
- **WHEN** the import of a card ends with an error of the app
- **THEN** the interface says that the import has stopped, and offers to try again. It never shows an import as running that is not

#### Scenario: Too little space on the phone
- **WHEN** the files do not fit on the phone
- **THEN** the app only offers to send them directly from the card

#### Scenario: Another project with the same name
- **WHEN** photos of an import still wait on the phone, and another project with the same name gets photos of a card
- **THEN** every photo arrives in its own project

### Requirement: Work without the server
The app SHALL import, show, edit and export photos without a connection, and SHALL send the changes later.

#### Scenario: Seen before
- **WHEN** the server cannot be reached
- **THEN** the app starts, shows the projects, lists and pictures that it has got before, and says that there is no connection

#### Scenario: Start with a connection
- **WHEN** a user opens the app on the list of projects or the library, and the server can be reached
- **THEN** the app shows at once what it got last time, asks the server meanwhile, and shows what is newer without a new start

#### Scenario: Login that has ended
- **WHEN** the app starts with what it got last time, and the server says that the login has ended
- **THEN** the login is shown instead

#### Scenario: Project for the way
- **WHEN** a user chooses to keep a project on the phone
- **THEN** all its photos can be opened and edited later without a connection, also RAW files with their camera profile or calibration and photos with a lookup table, and new ones are added whenever the project is opened with one

#### Scenario: Export without a connection
- **WHEN** a user exports photos of a kept project without a connection
- **THEN** the phone makes JPEG files with the edits, from its own photos that were neither changed nor turned with up to 24 megapixels and from all others with up to 2048 pixels, says so before, and names photos that it does not have

#### Scenario: Something the phone does not have
- **WHEN** a user opens something without a connection that the phone has not kept
- **THEN** the app says so, and does not wait for the server

#### Scenario: What opens without the server
- **WHEN** the server cannot be reached, and a user looks at the library, a project or the list of projects
- **THEN** a cloud marks each photo that opens only with the server, a phone with a check mark each one that opens from the phone, and the message about the connection explains the cloud
- **AND** a project has the phone only if all its photos open, the cloud only if it does not open at all, and otherwise no sign

#### Scenario: Signs with a connection
- **WHEN** the server answers again
- **THEN** these signs disappear

#### Scenario: Server is back
- **WHEN** the server answers again
- **THEN** changes are sent first, then what is shown is brought up to date without a new start, and no edit goes back to an older state meanwhile

#### Scenario: Proxy without its server
- **WHEN** a proxy answers that it does not reach Arciva
- **THEN** the app works as without a connection

#### Scenario: Another account
- **WHEN** a user logs out, or somebody else logs in
- **THEN** nothing that was kept for the first account can be seen, and the logout deletes it, also if the login had ended on the server before

#### Scenario: Logout while something is loading
- **WHEN** a user logs out, and an answer of the server arrives only afterwards
- **THEN** it is not kept for anybody

#### Scenario: Logout that breaks off
- **WHEN** the app ends in the middle of a logout or of leaving a server, and starts again without a connection
- **THEN** nothing of the account can be seen, the app asks for the login or the server, and deletes what is left

#### Scenario: Login that has ended
- **WHEN** the login of an account ends on the server, and the same account logs in again
- **THEN** what was kept for it is still there

#### Scenario: Kept answer that is deleted while it is asked for
- **WHEN** a logout, or a newer picture that needs the place, deletes a kept answer at the moment in which it is shown
- **THEN** it counts as not kept, and the app goes on

#### Scenario: Little free space
- **WHEN** a user looks at pictures while the phone has less than 500 MB of free space
- **THEN** they are shown, but not kept

#### Scenario: Event with a memory card
- **WHEN** a user imports a card at an event, rates and edits photos, and imports the same files from a computer at home
- **THEN** every photo is on the server once, with the ratings and edits of the phone

### Requirement: Changes on two devices
No edit SHALL be lost if two devices change the same photo without a connection. The interface SHALL send what a late change was based on, and SHALL say if another device had changed the same edits.

#### Scenario: Both changed the exposure
- **WHEN** both devices are connected again
- **THEN** the later edit is shown, and the other one is among the versions of the photo

#### Scenario: Only one changed the photo
- **WHEN** the server still has what the device saw last
- **THEN** the change of the device counts, however long ago it was made, and no version is added

#### Scenario: Stars on one device and a label on the other
- **WHEN** both are sent
- **THEN** the photo has both, because stars, label and flag are compared one by one

#### Scenario: Same stars changed on both
- **WHEN** both devices are connected again
- **THEN** the later stars count, also for the other photo of a RAW and JPEG pair

#### Scenario: Clock of a device is wrong
- **WHEN** the device sends its changes
- **THEN** the server corrects their times by the difference between both clocks

#### Scenario: Photo was turned meanwhile
- **WHEN** a device sends edits for the photo as it was before
- **THEN** the edits are turned with it

#### Scenario: Answer got lost
- **WHEN** a device sends the same changes again, or a project that it has made
- **THEN** nothing changes, and there is no second project or version

### Requirement: The login goes only to the chosen server
Without HTTPS, the app SHALL check that the server is the one that the user has chosen before it sends the login, and again after a change of the network. If another device has the address, the app SHALL send neither login nor photos to it and SHALL say so.

#### Scenario: Foreign network
- **WHEN** the phone is in a network in which another device has the address of the server
- **THEN** the backup sends nothing and waits

#### Scenario: Server was set up anew
- **WHEN** the server has another key than before
- **THEN** the user can choose it again on the login page

#### Scenario: Older server
- **WHEN** the server has no key yet
- **THEN** the app works as before, and remembers the key as soon as there is one

### Requirement: Lock of the app
The app SHALL offer a lock that opens with the fingerprint, the face or the code of the phone. While it is locked, nobody SHALL see or operate the interface. Turning the lock on or off SHALL need the same proof.

#### Scenario: Somebody else holds the phone
- **WHEN** the lock is on, and the app is opened again after more than a minute
- **THEN** it shows no photos before the phone has recognized its owner

#### Scenario: Short look at another app
- **WHEN** a user comes back within a minute
- **THEN** the app does not ask

#### Scenario: Overview of open apps
- **WHEN** the lock is on, and the overview of open apps is shown
- **THEN** it does not contain the last photo

#### Scenario: Unlock with large text
- **WHEN** the lock screen has less room than its contents in landscape or with larger text
- **THEN** the user can scroll to Unlock while the photos and the controls below stay hidden and unavailable

#### Scenario: Phone without a code
- **WHEN** the phone has no code
- **THEN** the lock cannot be turned on, and the settings say why

### Requirement: Limits of the page
The page in the app SHALL only run scripts of the interface, and SHALL only call functions of the app that the interface needs.

#### Scenario: Smuggled script
- **WHEN** text from a photo or a server gets into the page as HTML with a script
- **THEN** the script does not run

#### Scenario: Functions of the framework
- **WHEN** the page calls a plugin that the interface does not use, such as requests to any address
- **THEN** the app refuses

### Requirement: Way back
The button and the gesture "back" of the phone SHALL first close what lies above the page, then end what the page is busy with, and only then go to the page before.

#### Scenario: Back from the server address at first start
- **WHEN** a user chooses "Connect with your server" at first start and goes back on Android
- **THEN** the app shows the choice between the phone and a server again, just as with "Back" on the form

#### Scenario: Back while connecting
- **WHEN** a user goes back on Android while the app is connecting from that form
- **THEN** the form stays in the foreground and the connection attempt continues
- **AND** if it fails, going back returns to the choice again

#### Scenario: Open settings
- **WHEN** the settings are open, and the user goes back
- **THEN** only the settings close

#### Scenario: Selected photos
- **WHEN** a user is selecting photos and goes back
- **THEN** the selection ends, and the page stays

#### Scenario: Dialog that is busy
- **WHEN** a dialog cannot be closed because it is still working, and the user goes back
- **THEN** it stays open

### Requirement: Look of the phone
Without another choice in the settings, the app SHALL be light or dark as the phone is, also when that changes while it is open.

#### Scenario: Dark in the evening
- **WHEN** the phone becomes dark while the app is open
- **THEN** the app becomes dark, and the clock can still be read

### Requirement: Shared photos
The app SHALL take photos and videos that other apps share, and SHALL ask where they go before it imports them.

#### Scenario: From the gallery
- **WHEN** a user shares three photos in the gallery with Arciva
- **THEN** the app shows them, and imports them into the library or the chosen project

#### Scenario: Shared photos and another account
- **WHEN** photos were shared, but not imported, and somebody else logs in, after a logout, after the login has ended on the server, or on another server
- **THEN** the app shows and imports them only for the account that was known when they came, also if they could not be deleted before

#### Scenario: Shared before the login
- **WHEN** photos are shared while nobody is logged in
- **THEN** they wait for the account that logs in next, and for no other

#### Scenario: Photo that cannot be read
- **WHEN** one of the shared photos cannot be read
- **THEN** the app imports the others, and says how many are missing

#### Scenario: Address of a file that belongs to the app
- **WHEN** another app shares an address of the files of Arciva
- **THEN** the app ignores it
