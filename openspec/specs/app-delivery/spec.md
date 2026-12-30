# app-delivery Specification

## Purpose
How the server delivers the app and its data quickly and reliably.

## Requirements

### Requirement: Direct links
Every page SHALL load from its URL, also on the first visit.

#### Scenario: Shared project link
- **WHEN** a browser without the installed app opens a project URL
- **THEN** the app is served

#### Scenario: Missing file
- **WHEN** a script or API path does not exist
- **THEN** the server answers 404

### Requirement: Small first load
The app SHALL load page code on demand, and text responses SHALL be compressed. The code of the opened page and its first data SHALL be requested without waiting for the login check.

#### Scenario: Open the project list
- **WHEN** a user opens the project list
- **THEN** the code of the photo workspace is not part of the initial script

#### Scenario: Open a project link
- **WHEN** a logged in user opens the link of a project
- **THEN** the login check, the code of the workspace and the first photos are requested at the same time

#### Scenario: Open the library
- **WHEN** a logged in user opens the library
- **THEN** the login check, the code of the library and its first photos are requested at the same time

#### Scenario: Not logged in
- **WHEN** a visitor without a session opens the link of a project and logs in
- **THEN** the project is shown

#### Scenario: Quick start
- **WHEN** the app starts within 300 ms
- **THEN** no loading screen flashes up

### Requirement: Parallel requests
Reading photos SHALL not depend on database writes.

#### Scenario: Many thumbnails during an import
- **WHEN** a grid loads its thumbnails while photos are imported
- **THEN** no request fails because the database is locked

### Requirement: Images of the right size
Tiles SHALL load the smallest available image that looks sharp on the screen.

#### Scenario: Covers on a phone
- **WHEN** the start page is opened on a phone with two tiles per row and three pixels per point
- **THEN** the covers are loaded with 512 px

### Requirement: One broken page
If a page cannot be shown, the application SHALL say so and offer to load it again, and the other pages SHALL still work.

#### Scenario: Mistake on the map
- **WHEN** the map fails while it is drawn
- **THEN** a message replaces it, and the projects are one tap away

### Requirement: Offer to install
Where the browser can install the application, it SHALL offer that once. After "Not now", the offer MUST NOT come back by itself, and SHALL stay in the settings.

#### Scenario: Next visit
- **WHEN** a user chose "Not now" and opens the application again
- **THEN** no offer is shown, and the general settings have a button to install it

### Requirement: New versions are announced
When the browser has a new version but still shows the old one, the app SHALL say so with the next page and offer to load it. It SHALL NOT reload by itself, and SHALL NOT ask while photos are uploaded.

#### Scenario: After an update of the server
- **WHEN** a user opens the app after an update
- **THEN** a message offers to load the new version, and "Later" closes it

### Requirement: Closed by default
The server SHALL be reachable from its own computer only, until its operator opens it. With `APP_ENV=prod`, it SHALL NOT start with a secret key that is missing, short or printed in the documentation, nor with such a password of the database. The database, the queue and the tracing SHALL NOT be reachable from outside, and the containers SHALL run without the rights of an administrator.

#### Scenario: After the installation
- **WHEN** the supplied Compose file runs without changes
- **THEN** only the computer itself reaches Arciva, and nobody reaches the database, the queue or the traces

#### Scenario: Key of the template
- **WHEN** the secret key is still the one of a template
- **THEN** the server stops with a message that says what to do

### Requirement: Network of the desktop application
The owner SHALL be able to choose who opens the desktop application: only this computer, the own devices with Tailscale, or the home network as well. In other networks, it SHALL stay closed. `arciva serve` SHALL listen on this computer only, unless another address is given.

#### Scenario: In a hotel
- **WHEN** a laptop that is open to the home network joins another one
- **THEN** nobody in that network reaches Arciva

#### Scenario: Back at home
- **WHEN** the laptop is in the home network again
- **THEN** the phone reaches Arciva without a further step

#### Scenario: Allow another home network
- **WHEN** the owner opens the settings with the home network selected and no address to show
- **THEN** the selection stays in place and the settings explain how to reconnect or allow access on the current network
- **AND** opening the settings or pressing the selected option leaves access unchanged
- **WHEN** the owner chooses "Allow access on this network"
- **THEN** Arciva tries to open on the current network and shows the address if one is available
- **AND** if the request fails, the settings show the error and let the owner try again

### Requirement: Private folders of the desktop application
Folders that the desktop application creates for photos and the database SHALL be closed to the other accounts of the computer, also on another drive. The rights of a folder that exists already MUST NOT be changed. If other accounts can open it on Windows, the owner SHALL be told.

#### Scenario: Another drive
- **WHEN** the application starts for the first time with a new data folder on a second drive
- **THEN** only this user, the system and administrators can open the folder

#### Scenario: Folder from before
- **WHEN** other accounts of the Windows computer can open the data folder
- **THEN** the owner sees a message with the folder and with the way to close it, and it stays as it is

### Requirement: Closing a desktop window
On Windows and Linux, each desktop window SHALL check for work that the browser would warn about before leaving. If closing could lose work, the window SHALL ask once and close only on explicit confirmation. Cancelling or dismissing the question SHALL keep the window and its work open.

#### Scenario: Changes could not be kept
- **WHEN** the user tries to close the window with changes that could be saved neither on the device nor on the server
- **THEN** the window asks and Escape leaves the changes available for another try
- **AND** after saving succeeds the same window closes without asking

#### Scenario: Confirm closing
- **WHEN** the user confirms closing during an upload
- **THEN** the window closes without asking again

### Requirement: Folders in the window of the desktop application
The window of the desktop application SHALL let people choose a folder in the dialog of the system, and the server on the same computer SHALL read it. Only the page in this window SHALL be able to open the dialog. What is in a chosen folder SHALL only be given to the account that chose it, through the window on this computer, and until the application closes. Nothing outside the folder SHALL be reachable, neither with a path nor through links. A server without a window MUST NOT open or read folders this way.

#### Scenario: Page in a browser
- **WHEN** another website, another device or a browser on the same computer asks for the dialog
- **THEN** no dialog opens and the server refuses

#### Scenario: Two accounts
- **WHEN** another account asks for a file of a folder that somebody else chose
- **THEN** the server answers as if there were no such folder

#### Scenario: Link out of the folder
- **WHEN** the chosen folder has a link to a place outside of it
- **THEN** the link is not listed, and asking for it is refused

### Requirement: Place of the database in the desktop application
The owner SHALL be able to keep the database in another folder than the photos, so that it can be on a faster disk. `arciva database --move-to` SHALL bring an existing one there without changing it, and later starts SHALL use it. The settings of the window SHALL offer the same to the owner: they check the folder, and the next start moves the database before anything uses it. A new database SHALL NOT be on a network drive.

#### Scenario: Photos on a hard disk
- **WHEN** the owner moves the database to a folder on an SSD
- **THEN** Arciva starts with all photos, accounts and settings, and the old file is still there under another name

#### Scenario: Arciva is running
- **WHEN** the database is in use
- **THEN** it is not moved, and the owner is told to close Arciva

#### Scenario: Chosen in the settings
- **WHEN** the owner enters a folder in the settings
- **THEN** the database stays where it is until Arciva starts again, and the owner can cancel until then

#### Scenario: Move at the start fails
- **WHEN** the start cannot move the database to the chosen folder
- **THEN** Arciva starts with the old place, and the settings say why

#### Scenario: Other accounts
- **WHEN** somebody else than the owner asks for the place of the database
- **THEN** the server refuses it

#### Scenario: Network drive
- **WHEN** the owner chooses a folder on a network drive, or starts for the first time with all data on one
- **THEN** Arciva refuses it and says why

#### Scenario: Library on a network drive from before
- **WHEN** the database already is on a network drive
- **THEN** Arciva starts and warns

#### Scenario: Disk not connected
- **WHEN** the disk with the database is not there
- **THEN** Arciva does not start with an empty library, but says which folder it needs

### Requirement: Protection in the browser
All answers SHALL carry headers that allow only code of Arciva itself and forbid other websites to show its pages in a frame. Changes that a page of another website asks for SHALL be refused. If the operator names the hosts of the server, others SHALL be refused. Without such a list, the server SHALL answer to its addresses, to names that exist only in the own network or in Tailscale, and to a public name after a request has shown that it is the one of the server. Only for developers, the server SHALL trust the address of a development server.

#### Scenario: Other website
- **WHEN** a page of another website or of another program on the same computer sends a change
- **THEN** it is refused, although the browser is logged in

#### Scenario: Name of another website
- **WHEN** a website lets its own name lead to a server that has no list of names
- **THEN** its requests are refused

#### Scenario: Own domain without a setting
- **WHEN** the operator opens the server over HTTPS under the own domain
- **THEN** it answers, and from then on also to programs that use this name

### Requirement: Limits for what is sent
Values that no list or text can have SHALL be refused with a message, and never end in an error of the server. Names SHALL have one line without control characters and at least one visible character. Longer texts from earlier versions SHALL stay as they are.

#### Scenario: Page beyond every list
- **WHEN** a program asks for a page, a number of photos or a time that cannot exist
- **THEN** the request is refused, and the message says which value is wrong

#### Scenario: Name of spaces
- **WHEN** somebody names a project with nothing but spaces or invisible characters
- **THEN** it is refused

### Requirement: Private logs
Logs and traces SHALL NOT contain passwords, codes, tokens, the names of files, projects or clients, or the secret part of a gallery link. Each entry SHALL begin a line, and nothing else SHALL: what comes from outside is written without control characters.

#### Scenario: Log for a question
- **WHEN** a user sends the log to somebody who helps
- **THEN** it names photos and projects by their ID only

#### Scenario: Line break in an address
- **WHEN** a request without a login has an address with a line break
- **THEN** the log has one entry for it, with the line break as `\n`

### Requirement: Hint at new versions
The owner SHALL be able to let the server ask once a day whether there is a newer version. Without that choice, it SHALL NOT ask. The app SHALL offer this choice to the owner once, and SHALL NOT come back to it after an answer.

#### Scenario: First visit of the owner
- **WHEN** the owner has not decided yet
- **THEN** a message asks for it and says what GitHub learns, and nothing is sent before the owner agrees

#### Scenario: New version
- **WHEN** the owner has turned it on and there is a newer version
- **THEN** the settings name it and link to its description

#### Scenario: Another start the same day
- **WHEN** the owner has agreed and opens Arciva again within a day of a successful check
- **THEN** Arciva uses the saved result unless the owner explicitly checks again

#### Scenario: Offline
- **WHEN** the check fails
- **THEN** the app opens normally, the settings say the check failed and the next automatic attempt waits at least an hour

### Requirement: Offer an update
Arciva SHALL check for an update when the owner opens it and periodically while open, subject to the owner's choice. It SHALL offer a newer stable release above the next page and in Settings. It MUST NOT interrupt an import or open a dialog by itself. A browser with Arciva open SHALL also check for a new interface daily.

#### Scenario: Desktop startup
- **WHEN** the owner's first check in the original desktop window finds a newer package after the page appears
- **THEN** a short notice offers to install it without moving the page or waiting for navigation
- **AND** closing the short notice leaves the full offer on the next page and in Settings

#### Scenario: Later
- **WHEN** somebody postpones the offer
- **THEN** the same version stays in Settings and its notice waits a day on that device

#### Scenario: Connected Android app
- **WHEN** the owner has agreed and an Android package newer than the installed app is published
- **THEN** a connected phone offers the download and explains how to confirm the update in Android, even if the server is current or the user is not its owner

#### Scenario: Phone without a server
- **WHEN** the app runs without a server
- **THEN** it sends no update requests

### Requirement: Install on the computer running Arciva
Only the owner in the original window of the packaged Windows or Linux application SHALL be able to download and install an update through Arciva. The computer MUST choose the package itself and check the version, size and SHA-256 digest against the official release. Installation MUST wait for a separate confirmation to close after changes are saved.

#### Scenario: Windows
- **WHEN** the owner confirms the prepared update
- **THEN** the server stops and the Windows setup starts

#### Scenario: Linux
- **WHEN** the owner confirms a prepared update for this processor
- **THEN** Arciva exchanges the program folders, keeps the previous copy and starts with the same data folder and port

#### Scenario: Damaged package or cancelled download
- **WHEN** the download is incomplete, cancelled or does not match the release
- **THEN** no installer starts, the running version stays in place and the owner can try again

#### Scenario: Browser or server without a window
- **WHEN** the owner chooses to update from a browser
- **THEN** Arciva explains how to update on the host and the browser cannot start a program or stop the server

### Requirement: Desktop window resources
The desktop launcher SHALL open the page as soon as its server is ready and
SHALL avoid routing resource requests through Python when the window has no
listeners for them. Minimizing the window SHALL leave the page able to save
changes and the server able to finish exports.

#### Scenario: Starting the local archive on Windows
- **WHEN** a new Windows window starts its own server
- **THEN** the window can show what it is waiting for and elapsed seconds without access to the server
- **AND** it opens the archive only once the server is ready, or shows a failure if startup fails

#### Scenario: Cold start
- **WHEN** the local server starts listening
- **THEN** the launcher can proceed without waiting for a polling interval

#### Scenario: Loading a grid
- **WHEN** the desktop window loads thumbnails without request listeners
- **THEN** the browser handles the requests and its usual HTTP cache policy applies

#### Scenario: Work in the background
- **WHEN** the window is minimized and restored during an export
- **THEN** the export continues and the same page remains open

#### Scenario: Window fails to open
- **WHEN** the launcher exits after a failed window check
- **THEN** it stops its own server and leaves a previously running server alone

### Requirement: Desktop startup and local imports
The API and local worker SHALL start without loading the chat tool server or the
optional tracing SDK unless needed. With an OTLP endpoint configured, tracing
SHALL be set up before requests and worker jobs run. The local worker SHALL
resume queued and interrupted imports from the database in bounded groups,
ordered by queue time and photo ID, with missing times first.

#### Scenario: First chats in two accounts
- **WHEN** two accounts ask their first questions together and one stops its request
- **THEN** the tool code loads once outside the event loop and the other account can continue with its own server, session and key
- **AND** if loading fails, a later request can try again

#### Scenario: Restart during a large import
- **WHEN** a desktop installation restarts with more pending photos than one group
- **THEN** the server can start accepting requests before reading the backlog
- **AND** photos with equal or missing queue times are recovered without skipping any as earlier photos finish
- **AND** a duplicate delivery cannot process a photo twice at the same time or restart a finished import

#### Scenario: New work during recovery
- **WHEN** a new photo arrives and a user requests an interactive job
- **THEN** the new photo is accepted and the interactive job can take the next free worker ahead of queued imports

#### Scenario: Close during recovery
- **WHEN** the server stops while reading or processing a group
- **THEN** the local queue stops reading and leaves unfinished photos in the database for the next start
