## ADDED Requirements

### Requirement: Rules for the backup
The app SHALL let a user choose, for groups of albums, the project the photos go into and whether mobile data may be used. An album SHALL belong to one rule. A rule SHALL be reachable from its project.

#### Scenario: Two rules
- **WHEN** the camera goes into "Phone photos" with Wi-Fi only, an album goes into another project with mobile data, and the phone has only mobile data, which is not forbidden altogether
- **THEN** the photos of the album are sent, and those of the camera wait

#### Scenario: Files picked in a project without a rule
- **WHEN** a user picks files of the phone in a project that has no rule, and the rule of another project allows mobile data
- **THEN** the files wait for a network that is not metered, and the app says so

#### Scenario: Wi-Fi is back
- **WHEN** the phone reaches a network that is not metered
- **THEN** the waiting photos are sent, also while the app is closed

#### Scenario: Project made without a connection
- **WHEN** a rule names a project that the server does not have yet
- **THEN** the backup creates it once, and the photos arrive in it

#### Scenario: Project was deleted
- **WHEN** the project of a rule was deleted on the server
- **THEN** the photos go into the library, their changes wait on the phone, and the rule asks for another project

#### Scenario: Update of the app
- **WHEN** a user had the backup on before rules existed
- **THEN** it goes on as one rule without a project, with the same albums and network, and the app offers to give it one

#### Scenario: Photo without a project
- **WHEN** a photo of the phone belongs to a rule without a project
- **THEN** it can be looked at, and the app offers to give the rule a project to rate and edit it

### Requirement: Backup without the app
New photos SHALL be sent while the app is closed, whether the user has swiped it away or Android has ended it. A start of the app in the background without new photos MUST NOT start a run of the backup. The network and the account of the rules SHALL count as always.

#### Scenario: Swiped away
- **WHEN** a user swipes the app away and then takes a photo
- **THEN** it is sent without opening the app

#### Scenario: Wi-Fi comes later
- **WHEN** the photo was taken without Wi-Fi, and the rule does not allow mobile data
- **THEN** it is sent once there is Wi-Fi

#### Scenario: Force stop
- **WHEN** a user stops the app in the settings of Android
- **THEN** nothing is sent until somebody opens it

### Requirement: Wi-Fi without internet
From Android 9 on, the backup SHALL also begin in a network that is not metered and in which Android finds no internet, if the app can recognise the server by its certificate or its key. The rules for metered networks MUST NOT change. Neither a photo nor the login MUST be sent before the server has shown who it is.

#### Scenario: Server at home without internet
- **WHEN** the phone is in the Wi-Fi of the server, Android finds no internet there, and the user has connected the app with the server
- **THEN** new photos are sent, also while the app is closed

#### Scenario: Metered network
- **WHEN** Android finds no internet in a metered network, and the rule does not allow mobile data
- **THEN** the photos wait

#### Scenario: A login page answers
- **WHEN** something else answers at the address of the server, for example the login page of a hotel
- **THEN** it gets neither a photo nor the login

#### Scenario: The server cannot show who it is
- **WHEN** the server has no certificate, the app does not know its key, and Android finds no internet
- **THEN** the backup waits in the background, and the app says why

#### Scenario: Reason in the app
- **WHEN** photos wait because of a Wi-Fi in which Android finds no internet
- **THEN** the app says so and what the user can do, and it says nothing of it if no photo waits

#### Scenario: Update of the app
- **WHEN** a backup or an import was planned by a version before
- **THEN** it follows this rule after the next start of the app, once, and nothing that runs or waits is lost

### Requirement: Server that is not there
If the server does not answer in the network of the phone, the backup and the import of a card SHALL plan their next try after at most 30 minutes. Android MAY move it to later. If the server answers with an error, the pause MAY grow further. Opening the app SHALL end the pause. No photo MUST be lost, and no second run MUST be planned.

#### Scenario: Back at home
- **WHEN** photos waited all day in a Wi-Fi without the server, and the phone comes home
- **THEN** the next try is planned after at most 30 minutes and sends them, without opening the app. Android can move it to later

#### Scenario: Somebody opens the app
- **WHEN** the backup waits for its next try, and the user opens the app or taps on "Back up now"
- **THEN** it begins at once

#### Scenario: Nobody is logged in
- **WHEN** no login is stored on the phone and the server is not there
- **THEN** the backup asks no server until the next login, and sends nothing to another account that logs in

#### Scenario: Server with a problem
- **WHEN** the server answers with an error each time, also because it has no space left
- **THEN** the pause grows, as with every other work

### Requirement: State of the backup
The app SHALL show for each rule how many photos are backed up, wait and failed, why photos wait, and when the last one arrived.

Settings SHALL distinguish failed files and files over the server limit from waiting uploads, explain missing access and lead to **This phone** for the details. Only matching counts for the current account and selection MAY be reported as having no pending uploads. An empty queue MUST NOT be taken as evidence that every file on the phone is on the server.

#### Scenario: No files waiting after a failure
- **WHEN** one selected file could not be read, another was too large and all other uploads finished
- **THEN** Settings shows both problems and the link to the details

#### Scenario: Counts unavailable
- **WHEN** access to photos was revoked, a rule is being counted or the latest status request failed
- **THEN** Settings says why the status is uncertain and makes no claim that the backup finished

#### Scenario: Older app
- **WHEN** the app has no rules
- **THEN** the controls and any known failures remain in Settings, and missing counts do not mean the albums are empty

#### Scenario: On the way
- **WHEN** a user took photos without Wi-Fi, and the rule does not allow mobile data
- **THEN** the page and the tiles of these photos say that they wait for Wi-Fi

#### Scenario: One file failed
- **WHEN** a file cannot be sent
- **THEN** the page names it with the reason, and offers to try again

### Requirement: Delete from the phone what was deleted in Arciva
If the user asks for it, the app SHALL delete photos from the phone that the user has deleted for good in Arciva. The server SHALL confirm this for each file right before. Whatever the app deletes from the phone SHALL be exactly the file that was backed up, by its checksum.

#### Scenario: After sorting out
- **WHEN** a user has deleted 200 phone photos in Arciva and chooses to delete them from the phone as well
- **THEN** the app says how many there are and how much space they take, and Android asks once more

#### Scenario: A file that Android does not know as a photo
- **WHEN** the last copy of such a file would go, such as a RAW file from a memory card
- **THEN** the app asks about it itself and says that no copy is left, and without a yes it stays

#### Scenario: The user says no to Android
- **WHEN** Android asks, and the user says no
- **THEN** nothing is deleted, also no file that Android has not asked about

#### Scenario: Restored
- **WHEN** a photo was taken out of the trash before
- **THEN** it stays on the phone

#### Scenario: Changed without a trace
- **WHEN** another app has changed the file since the backup, but not its date
- **THEN** it stays on the phone, whether the server still has the old file or not

#### Scenario: Still in the trash
- **WHEN** a photo is in the trash of Arciva
- **THEN** it stays on the phone, and the app says so

#### Scenario: Only what was deleted
- **WHEN** a user wants to keep all photos on the phone that the server has
- **THEN** they can choose that only the deleted ones go, whatever their age

### Requirement: Saving mobile data
On a metered network, the app SHALL send changes and ask for lists, and SHALL load pictures only as far as the user has allowed it: not at all, up to an amount per month, or without a limit. It SHALL send originals on a metered network only for rules of the backup that allow mobile data, or if the user asks. It SHALL count what it uses on metered networks and show it. The user SHALL be able to forbid mobile data altogether, and then nothing SHALL cross a metered network, also not for such rules, and also no pictures of maps. Before a film, a download, an import by hand or from a card, or another large file crosses a metered network, the app SHALL ask the user, also if it does not know the size or the network. It SHALL refuse large files that nobody has allowed. What is allowed for a project SHALL count only for its pictures, and SHALL end with the project, with the page and with the login.

#### Scenario: Wi-Fi ends during an import
- **WHEN** photos are imported by hand or from a card on Wi-Fi, and the phone changes to mobile data
- **THEN** the import stops and says why, sends nothing with mobile data, loses no photo, and goes on with the next Wi-Fi or as soon as the user allows it

#### Scenario: Wi-Fi ends during a download
- **WHEN** a download began on Wi-Fi, and the phone changes to mobile data
- **THEN** it waits for the next Wi-Fi

#### Scenario: Hardly any space left
- **WHEN** a user loads missing pictures, and the phone has no space to keep them
- **THEN** the app loads none of them, and says that there is too little space

#### Scenario: Stars on the train
- **WHEN** a user rates photos on mobile data, and only changes and lists are allowed
- **THEN** the stars reach the server, and no picture is loaded

#### Scenario: Limit of the month
- **WHEN** the amount for the month is used up
- **THEN** the app loads no more pictures on mobile data, sends no originals, and says so

#### Scenario: Limit while a project is loaded
- **WHEN** a user loads the pictures of a project, and the amount for the month is reached on the way
- **THEN** the app loads no more of them, and says that the amount is used up

#### Scenario: Data Saver of Android
- **WHEN** the phone restricts data for apps in the background
- **THEN** the app behaves as if only changes and lists were allowed, unless mobile data is forbidden altogether

#### Scenario: Wi-Fi
- **WHEN** the phone reaches a network that is not metered
- **THEN** the missing pictures of what is shown are loaded without a new start

### Requirement: Files of a server without HTTPS
The app for Android SHALL send the login only to a server that it has checked, also for downloads, and also when a download starts or goes on later or in another network. It SHALL go on with a part only if the server confirms that it is still the same file, and otherwise begin anew. Other apps SHALL see a file only when it is complete. A download SHALL end with the login that began it. Cookies that another device has left SHALL NOT keep the user from logging in.

#### Scenario: The download waits for Wi-Fi
- **WHEN** a download waits for Wi-Fi, and in the next Wi-Fi another device has the address of the server
- **THEN** that device gets neither the login nor a question for the file, and the download waits for the right server

#### Scenario: The file changes on the way
- **WHEN** a download of a whole project is interrupted, and the project changes before it goes on
- **THEN** the app loads it from the beginning, and never puts two versions together

#### Scenario: Another account
- **WHEN** a user logs out during a download, or somebody else logs in
- **THEN** the download ends, and no part of it stays on the phone

#### Scenario: Downloads from before the update
- **WHEN** a version before has given a download to Android, and it is not complete
- **THEN** the app ends it there and begins it anew once, if somebody is logged in. If nobody is, it says that the download has ended

#### Scenario: The app ends when a file is complete
- **WHEN** the app ends just after the last byte
- **THEN** the next run loads nothing again, and there is one file

### Requirement: Message without a connection
The app SHALL say that there is no connection while the phone has no network or the server does not answer, also if it starts like that. The message SHALL go away by itself once the server answers. A Wi-Fi in which Android finds no internet SHALL count as a network. Mobile data that the user has turned off for Arciva SHALL have its own message. An app without a server MUST NOT show any of them.

#### Scenario: Start without a network
- **WHEN** the user opens the app with Wi-Fi off, and turns it on later
- **THEN** the app says "No connection" from the start, and stops saying it once the server has answered

#### Scenario: Network without the server
- **WHEN** the phone gets a network in which the server does not answer
- **THEN** the message stays

#### Scenario: Server in an unchecked Wi-Fi
- **WHEN** Android finds no internet in the Wi-Fi, and the server answers
- **THEN** the app shows no message

### Requirement: Lists without a connection
Without a connection, the library and the projects SHALL show what the app has kept of the server together with every photo whose file is on the phone, whether it was sent or not. A photo MUST NOT disappear from a list because it was taken, or sent, after the list was kept. If the app has kept nothing of a list, the phone SHALL show what it has itself, say that photos and projects of the server are missing, and mark the numbers in it as those of the phone. The rest SHALL appear by itself once the server answers.

This SHALL only happen while there is no connection. If the server answers, also with an error or with the end of a login, its answer counts. Another account SHALL see nothing of it. A filter that only the server can answer SHALL say that there is no connection.

#### Scenario: New photos on the way
- **WHEN** a user has opened the library at home, takes photos without a connection, and starts the app again
- **THEN** the library shows the new photos and all that it showed before

#### Scenario: Sent in the meantime
- **WHEN** photos were sent while the app was closed, and the user then opens it without a connection
- **THEN** these photos are in the library and open

#### Scenario: Nothing was kept
- **WHEN** a user opens the library or a project for the first time without a connection
- **THEN** it shows the photos of it that are on the phone, "{n} photos on this phone" as their number, and that the rest is missing until the server can be reached

#### Scenario: The connection is back
- **WHEN** the server answers again while such a list is open
- **THEN** the photos of the server appear in it without anything the user does, and the number is that of the whole list

#### Scenario: Login has ended
- **WHEN** the server answers with 401
- **THEN** no list shows photos of the phone in place of the answer

### Requirement: Log of the phone
The app SHALL NOT write contents into the log of the phone, with or without a server: no names of files, albums or projects, no addresses, no accounts, and nothing of what its page asks or answers. It MAY write what kind of error happened where.

#### Scenario: Error report of the phone
- **WHEN** a user makes an error report of Android after working with the app
- **THEN** the lines of the app in it name no photo, no project, no server and no account

### Requirement: Server that is older than the app
The app can be newer than its server, which leaves out fields that it does not know and answers that the edits are saved. The app SHALL ask what the server can do before it sends such fields, on every way: at once, late, while the page is closed, for many photos, and for versions and saved looks. It SHALL never leave a part out by itself without a word, and SHALL send everything that the server knows.

#### Scenario: Tools that the server cannot save
- **WHEN** the server does not name `look-steps`
- **THEN** looks, lines for the perspective and grain like film cannot be used, and say that the server needs an update. All other tools work, and make only edits that this server keeps

#### Scenario: Such an edit is there already
- **WHEN** a photo has an edit with a part that the server does not know
- **THEN** the edit stays on the device with the message that the server needs an update. The stars of the photo and the edits of other photos are sent at once

#### Scenario: A look is taken off
- **WHEN** a photo had a look, and new edits without one are sent to a server that does not know looks
- **THEN** they are saved at once, as only what they are based on has the look

#### Scenario: A change is held back for another reason than expected
- **WHEN** a request is not sent because a part would be lost, and the app had not seen this before
- **THEN** its edits wait like the others, and the app tries again after a minute at the earliest or when something changes. Everything else is sent

#### Scenario: The server was updated
- **WHEN** the server names `look-steps`, while the app is open or at its next start
- **THEN** the edits that wait are sent, and the tools can be used

#### Scenario: Nobody knows
- **WHEN** the server cannot be reached, or answers with an error such as 503
- **THEN** the edits wait as without a connection, and nothing is said about an update

#### Scenario: A function that the server does not have
- **WHEN** the app asks for something that came with a newer version, such as the questions about people
- **THEN** it says that the server needs an update, and does not claim that something was not found

### Requirement: Photos without a picture on the phone
A photo that is on the server and has no picture on the phone SHALL stay at its place, shown as a blurred tile with a sign, and SHALL NOT look like a photo that failed. The app SHALL say above the photos how many these are and how much data loading them needs, and SHALL offer to load them and to show only what is on the phone.

#### Scenario: Library on mobile data
- **WHEN** a user opens a month that was never shown on this phone, and pictures are not allowed on mobile data
- **THEN** the month has all its photos as blurred tiles, and a row offers to load them with the megabytes it takes

#### Scenario: One photo
- **WHEN** a user taps a blurred tile and chooses to load it
- **THEN** this photo is loaded and opened, and the amount counts for the month

#### Scenario: Only those with a picture
- **WHEN** a user chooses "With a picture on this phone"
- **THEN** only photos that have a picture on this phone are shown, and the filter is named like that above them. It does not say that a photo is nowhere else, nor that it opens in full size without the server, which the sign on each photo says

#### Scenario: Not sent yet, and no connection
- **WHEN** a user of a server opens a photo that is only on this phone, while there is no connection
- **THEN** the large picture from the gallery is shown, and nothing says that the photo is not on this phone

#### Scenario: Rate without a picture
- **WHEN** a user selects blurred tiles and moves them to a project
- **THEN** it works, as it needs no picture

### Requirement: Work before the backup
A photo that is only on the phone SHALL be put into projects like any other, and in a project it SHALL be rated, flagged and edited like any other. These changes SHALL be kept on the phone at once and SHALL NOT be lost by a restart. Stars, flag and label SHALL reach the server with the photo, and edits SHALL follow while the app is open. The app SHALL NOT delete a photo from the phone while changes for it wait, and SHALL NOT drop changes because time has passed.

#### Scenario: Edited on the way
- **WHEN** a user takes a photo without Wi-Fi, edits it in its project and gives it five stars, and the backup sends it at home
- **THEN** the photo is on the server with the stars, and with the edits once the app is open

#### Scenario: Restart
- **WHEN** the phone restarts before the backup
- **THEN** the edits are still there

#### Scenario: Deleted in the gallery
- **WHEN** a user deletes an edited photo in the gallery before its backup
- **THEN** the app lists it under the photos that are gone, and drops its changes only after the user has confirmed

#### Scenario: Same file from a computer
- **WHEN** the same file was imported from a computer before the backup of the phone
- **THEN** there is one photo, with the changes of the phone merged as for two devices

#### Scenario: Photo arrives at night
- **WHEN** the backup sends a photo with five stars and edits while the app is closed
- **THEN** the server has the photo with its stars at once, shows no suggested deletion for it, and gets the edits when the app is opened

#### Scenario: Permission taken away
- **WHEN** the app may not read the photos of the phone any more
- **THEN** no photo counts as gone, and no change is dropped

### Requirement: Use without a server
The app SHALL offer to be used on the phone alone, with no server and no account. It SHALL then show the photos of the chosen albums in a timeline, and let the user put them into projects, rate, flag and edit them there, and export and share them. It SHALL keep all of this on the phone, SHALL NOT change or copy the photos of the gallery, and SHALL NOT send anything anywhere. What needs a server SHALL be hidden or say so.

#### Scenario: First start
- **WHEN** a user opens the app for the first time and chooses to use it on this phone
- **THEN** the app asks for the photos of the phone, shows them, and asks for no address and no login

#### Scenario: A form without a server
- **WHEN** a user without a server opens a page or a dialog with fields, or the first page of the app
- **THEN** the phone sends nothing, also not what the browser of Android would ask about these fields by itself

#### Scenario: The way to the network cannot be closed
- **WHEN** somebody uses the app without a server, and the browser of Android is too old to keep everything on the phone, or does not confirm it
- **THEN** the app shows no page and says why, and nothing of the library is lost

#### Scenario: Edited and exported
- **WHEN** a user edits a photo, closes the app, opens it the next day and exports the photo
- **THEN** the edits are still there, the export has them, and the photo in the gallery is as it was

#### Scenario: Photo of a camera without a time zone
- **WHEN** a photo is copied to the phone days after it was taken, and the date in it has no time zone
- **THEN** the timeline shows it on the day on the clock of the camera, and it stays there after a server is connected

#### Scenario: Something that needs a server
- **WHEN** a user opens a RAW file or looks for the search
- **THEN** the app shows the picture inside the RAW file, offers no search, and says that a server adds both

#### Scenario: Photo deleted in the gallery
- **WHEN** a user deletes a photo in the gallery of the phone
- **THEN** it is gone from the timeline and from its projects

#### Scenario: Removed from Arciva
- **WHEN** a user without a server removes a photo in the app
- **THEN** it leaves the library and its projects, stays in the gallery, and can be brought back with its stars and edits

#### Scenario: Taken out of a project
- **WHEN** a user without a server takes a photo out of a project, and its album belongs to that project
- **THEN** it stays in the library, and neither the next look at the gallery nor the backup after a login puts it back into the project

#### Scenario: A project deleted without a server
- **WHEN** a user without a server deletes a project, also the one that the app has made, and confirms it with its name
- **THEN** its photos stay in the library, and the next look at the gallery does not make the project again

#### Scenario: Deleted from the phone as well
- **WHEN** the user chooses in the same dialog to delete the photo from the phone, and agrees when Android asks
- **THEN** the file is in the trash of the phone, and if it is restored there, the photo has its stars and edits again

#### Scenario: Phone without a trash
- **WHEN** the phone has a version before Android 11
- **THEN** the dialog offers to remove the photo from Arciva only, says that these versions have no trash, and names the gallery app for deleting

#### Scenario: Removed from Arciva, then restored in the gallery
- **WHEN** a photo was removed from Arciva, and its file goes to the trash of the phone and is restored there
- **THEN** the photo stays removed and is not sent, until the user brings it back in Arciva or shares it with Arciva
- **AND** while the file is in the trash, "This phone" does not say that it is in the gallery

#### Scenario: The user says no to Android
- **WHEN** the user does not agree when Android asks
- **THEN** the photo stays in the gallery and in Arciva

#### Scenario: Removed before the first login
- **WHEN** an account takes over a library from which photos were removed, and turns the backup on
- **THEN** no removed photo is sent or shown, until the user brings it back

#### Scenario: Edits on a new phone
- **WHEN** a user saves the edits as a file, and reads it on another phone that has some of the photos
- **THEN** these photos have their projects, stars and edits again, and the others get them when they come

#### Scenario: Newer edits on this phone
- **WHEN** a user reads a file, and a photo was edited on this phone after the file was saved
- **THEN** the newer edits stay

#### Scenario: What the file adds reaches the server later

- **WHEN** a file adds a flag to a photo that got a star on this phone after the file was saved, and the user connects the phone with a server
- **THEN** the server gets both, each with its own time, and what somebody has said later there stays

#### Scenario: The user has taken something out

- **WHEN** a user reads a file with a photo that they have removed from Arciva, or have taken out of the project, on this phone
- **THEN** it stays removed, or out of the project

#### Scenario: The server has deleted a project

- **WHEN** a user saves a file, and a project was deleted on the server before they went on without it
- **THEN** the file has only those of its photos that have changes which never reached the server

#### Scenario: Broken file
- **WHEN** a user reads a file that is broken, cut off or not of Arciva
- **THEN** the app says so, and nothing changes

#### Scenario: First edit
- **WHEN** a user without a server gives a photo its first stars or edits
- **THEN** the app says that they are only on this phone, and offers to save them as a file

#### Scenario: Only removed, and nothing else
- **WHEN** a user without a server has only removed photos, and an account logs in for the first time
- **THEN** the app asks whose the library becomes, as with any other work in it

#### Scenario: The library cannot be read
- **WHEN** the backup runs while the app cannot read its library
- **THEN** it sends nothing, says why, tries again later, and then goes on as usual

#### Scenario: The library breaks
- **WHEN** the file of the library is broken and the app begins a new one
- **THEN** photos that the user had removed stay removed and are not sent, and the backup of everything else goes on, also for other accounts on this phone
- **AND** an account that logs in for the first time is asked about them before it can send them

#### Scenario: Only some photos allowed
- **WHEN** a user without a server allows only selected photos
- **THEN** the app shows exactly these, says so, and offers to select more or to allow all

#### Scenario: Another album
- **WHEN** a user without a server adds an album
- **THEN** its photos are in the library beside those of the camera

#### Scenario: Photo from another app
- **WHEN** another app shares a photo with Arciva on a phone without a server, and the user chooses a project
- **THEN** the photo is in this project, and in the gallery exactly once with the bytes that were shared

#### Scenario: Shared while the library is still being made
- **WHEN** a photo is shared before the app has looked at the whole gallery
- **THEN** the page says that the photo is saved and still being added, for how long already, and why it takes longer

#### Scenario: Shared before a login
- **WHEN** a photo that was shared without a server still waits, and an account logs in
- **THEN** this account neither sees nor gets it

#### Scenario: Memory card
- **WHEN** a user imports a memory card and names a project
- **THEN** each file is copied to the phone and compared with the card, the photos are in this project, and nothing on the card is changed

#### Scenario: Card before the first login
- **WHEN** an account then takes the library of the phone over
- **THEN** the photos stay in their project, and none is sent before a rule of the backup covers their album

### Requirement: A server later
A user who works without a server SHALL be able to connect one at any time. Photos, projects, ratings and edits of the phone SHALL then reach the server as the rules of the backup allow, each once, and SHALL stay usable on the phone meanwhile.

#### Scenario: After a month on the phone
- **WHEN** a user with 300 edited photos and two projects connects a server and turns the backup on
- **THEN** the server gets the photos with their edits, stars and projects, and the phone shows the same as before

#### Scenario: The server has some of the photos
- **WHEN** the same files were imported on the server from a computer before
- **THEN** each photo is there once, and the changes of the phone are merged as for two devices

#### Scenario: Not covered by a rule
- **WHEN** an edited photo is in an album that no rule of the backup names
- **THEN** it stays on the phone with its edits, and the app counts it as not backed up

#### Scenario: Connection breaks on the way
- **WHEN** the connection breaks while photos and changes are sent
- **THEN** it goes on later, and no project, photo or version exists twice

#### Scenario: Another account on the phone
- **WHEN** a user logs out and keeps the library on the phone, and somebody else logs in
- **THEN** the second account sees nothing of it, and the app offers an empty library

#### Scenario: Two people move to another server
- **WHEN** two people have used the app on one phone, and both log in on another server
- **THEN** each is only offered the library that was used with the same email, and hears nothing of the other one

#### Scenario: The server of before has deleted a project
- **WHEN** a user takes over a library with a project that its server has deleted
- **THEN** all photos come along, and the project only with photos that have changes which never reached that server and that are in no other project

#### Scenario: Another email on the new server
- **WHEN** a user has another email on the new server, and enters the one of before on "This phone"
- **THEN** the app offers the library of that login, and says the same as for an unknown email if there is none

#### Scenario: Whose library it becomes
- **WHEN** a user logs in for the first time on a phone whose library has projects, stars or edits and never had an account
- **THEN** the app asks once whether this account gets them, names the account, suggests no answer, and sends nothing of them before the answer

#### Scenario: Kept apart
- **WHEN** the user keeps the library apart
- **THEN** nothing of it is sent or deleted, and the account can still take it over later

#### Scenario: Another account after a takeover
- **WHEN** one account has taken the library over, and another one logs in on the same phone
- **THEN** the other account sees nothing of it and is asked nothing

#### Scenario: Ended while the address changes
- **WHEN** the app ends at any moment while a server is connected
- **THEN** the next start has the old address or the new one, with all changes and with the settings of the interface

#### Scenario: Failed login
- **WHEN** the login on the new server does not work
- **THEN** its page leads back to the phone without a server, with the library as it was

### Requirement: Library of the phone after a logout
A logout SHALL ask what happens with the library of the phone if there is one: keep it locked, open it on this phone without an account, or remove it from Arciva. "Keep locked" SHALL be the first choice. The question SHALL say how many changes the server does not have. Until the app can be started without a server, a logout SHALL keep the library locked without a question. An expired login SHALL NOT change anything.

#### Scenario: Kept locked
- **WHEN** a user logs out and keeps the library locked
- **THEN** nobody sees anything of it, also not without a server, until the same account logs in on the same server

#### Scenario: Opened on this phone
- **WHEN** a user logs out and opens the library on this phone, changes a photo, and logs in again
- **THEN** the account gets the library back with the change and without a question, and no other account hears of it in between

#### Scenario: What the server has stays visible
- **WHEN** the server has photos, projects, stars and edits of this phone, some of them from other devices, and the user opens the library on this phone at the logout
- **THEN** the phone shows them as they were on the server right before
- **AND** the next login of this account sends only what was changed since
- **AND** if the server does not send them, the user stays logged in and nothing changes
- **AND** a photo that was taken out of a project on another device, or whose project was deleted, is not in it on the phone either

#### Scenario: A change is still on its way at the logout
- **WHEN** a user gives 5 stars that the server does not get before the logout, opens the library on this phone, gives 3 stars there and logs in again
- **THEN** the phone shows 5 stars after the logout
- **AND** in the end, the phone and the server have 3 stars

#### Scenario: The library does not come back at once
- **WHEN** the library that was left to the phone cannot be given back at the login
- **THEN** it stays complete on the phone, and the next start gives it back with the same photos and projects
- **AND** the server has no project twice

#### Scenario: The app ends during a logout
- **WHEN** the app ends right after the session, before the library is opened on the phone or removed
- **THEN** the library is locked, nothing is deleted later by itself, and the same login shows it again

#### Scenario: Removed
- **WHEN** a user removes the library at the logout
- **THEN** the app asks once more and says how many changes are lost, the photos stay in the gallery, and nothing on the server changes
