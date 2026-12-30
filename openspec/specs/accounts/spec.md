# accounts Specification

## Purpose
Who may use the server, and how accounts are protected.

## Requirements

### Requirement: Closed sign-up
The login page SHALL offer to create an account only as long as the server has none. The first account SHALL need the setup code, which the server writes to its log or which its operator has set, and SHALL own the server. The window of the desktop application SHALL NOT ask for the code. Each account SHALL see its own photos only.

The page SHALL wait for the selected server to confirm which form to show and whether a setup code is required. Until then it SHALL offer no fields to the user or a password manager and no way to submit credentials.

#### Scenario: Slow answer
- **WHEN** the server has yet to say whether there is an account
- **THEN** the page shows what it is checking and keeps the way to change servers available in the phone app
- **AND** the first form shown asks for the existing password for login or a new password for the first account
- **AND** only a device with a mouse and keyboard focuses the email field automatically

#### Scenario: Failed or incomplete answer
- **WHEN** the check fails, times out or returns an unusable answer
- **THEN** the page explains what failed and offers to try the check again in place
- **AND** an answer from a previous attempt or another server cannot change the form

#### Scenario: The server rejects the format of the email
- **WHEN** the server identifies the email field as invalid on login or account creation
- **THEN** the form associates a translated correction with the email field and focuses it
- **AND** the password stays intact and the form does not display raw validation data

#### Scenario: Connection returns
- **WHEN** the network comes back before the form is ready
- **THEN** a check that was waiting or failed resumes automatically
- **AND** reconnecting after the form is ready keeps the password and any second factor step in place

#### Scenario: New server
- **WHEN** a browser opens a server without accounts
- **THEN** it offers to create the first account and asks for the setup code

#### Scenario: Stranger
- **WHEN** somebody without the code finds a new server first
- **THEN** no account is created, and guessing the code is limited

#### Scenario: Server in use
- **WHEN** a browser opens a server with an account
- **THEN** it offers the login only, and a request to sign up is refused

### Requirement: The owner manages the accounts
Only the owner SHALL be able to add, lock, unlock and delete accounts and to set a new password for them. Each of these SHALL need the password of the owner. The first account of a server from an earlier version SHALL become the owner.

#### Scenario: Second account
- **WHEN** the owner adds an account in the settings
- **THEN** the new account can log in and has an empty library

#### Scenario: Not the owner
- **WHEN** another account asks for the list of accounts or tries to change one
- **THEN** the request is refused

#### Scenario: Locked
- **WHEN** the owner locks an account
- **THEN** all its devices are logged out, it cannot log in, and its photos are kept

#### Scenario: Deleted
- **WHEN** the owner deletes an account
- **THEN** it cannot log in any more, and its photos, the folder with its name and its shared galleries are deleted
- **AND** the photos are deleted later if the drive with the originals is not connected

### Requirement: Good passwords
A new password SHALL have at least 12 characters, and SHALL NOT be a common one or little more than the email address. Existing passwords SHALL stay valid.

#### Scenario: Common password
- **WHEN** a user chooses a password from the list of common ones
- **THEN** the form says that it is easy to guess, and nothing changes

### Requirement: Change the password
A user SHALL be able to change the password after entering the current one. All other devices SHALL be logged out.

#### Scenario: Changed
- **WHEN** a user changes the password on the computer
- **THEN** the computer stays logged in, the phone does not, and the old password no longer works

#### Scenario: Logged out while open
- **WHEN** the application is open on a device whose session has ended, and the device sends its next request
- **THEN** it shows the log in page

#### Scenario: Wrong current password
- **WHEN** the current password is wrong
- **THEN** the password stays unchanged and the form focuses the current password, with the error below it
- **AND** both entries stay in the form so the user can correct just the current password

### Requirement: Forgotten password
The owner, and somebody with access to the server by a command, SHALL be able to set a new password for an account, and to remove its second factor.

#### Scenario: Forgotten
- **WHEN** the command or the owner sets a new password
- **THEN** the account can log in with it and all its devices are logged out

#### Scenario: Locked out
- **WHEN** somebody opens "Forgot your password?" on the log in page
- **THEN** the page says who can set a new password, and how the owner does it for the own account

#### Scenario: Desktop application
- **WHEN** the owner starts `arciva password --account` with their email address in a terminal
- **THEN** the program asks for the new password without showing it

### Requirement: Second factor
A user SHALL be able to protect the account with the codes of an authenticator app. Turning it on SHALL need the password and a right code, SHALL give recovery codes, and SHALL log out all other devices. Each code SHALL work once. The database SHALL only hold the secret of the app encrypted.

The application SHALL keep setup open while it waits for the server and until the user confirms keeping the recovery codes. This applies both in Settings and when the server requires a second factor. The application SHALL show the codes only once and SHALL NOT store them on the device.

#### Scenario: Waiting for activation
- **WHEN** a user submits the code from the app
- **THEN** Cancel, Done, the close button, Escape, Back and links out of Settings cannot dismiss setup
- **AND** required setup disables Log out, and both flows ask the browser to warn before closing or reloading the page
- **AND** if the server refuses the code, the entry stays and the user can try again or cancel

#### Scenario: Keep the recovery codes
- **WHEN** the server returns the recovery codes
- **THEN** the same protection stays in place while the codes are visible
- **AND** confirming that the codes are safe clears them from the screen and allows Settings to close or required setup to finish

#### Scenario: Log in
- **WHEN** a user with a second factor enters the right password
- **THEN** the login page asks for the code, and logs in only with a right one

#### Scenario: Phone lost
- **WHEN** a user enters a recovery code instead
- **THEN** the login works, and this recovery code does not work again

#### Scenario: Turn off
- **WHEN** somebody at an open device turns the second factor off without the password and a code
- **THEN** it stays on

### Requirement: Required second factor
The operator SHALL be able to require a second factor. An account without one SHALL then only be able to set it up and to log out, and SHALL NOT be able to turn it off. The account response SHALL report whether the server requires a second factor (`second_factor_required`) separately from whether the user still needs to set it up (`second_factor_missing`).

#### Scenario: Account without a second factor
- **WHEN** a user without a second factor logs in to such a server
- **THEN** the application shows only how to set one up, and the server refuses requests for photos

#### Scenario: Set up
- **WHEN** the user has entered the first right code and has kept the recovery codes
- **THEN** the application opens

#### Scenario: Required and already on
- **WHEN** the user opens the account settings with a required second factor set up
- **THEN** the settings show "On" and explain that the server requires it
- **AND** the settings offer no way to turn it off and the server refuses removal with status 409

#### Scenario: Optional and already on
- **WHEN** the user opens the account settings with an optional second factor set up
- **THEN** the settings show "On" and offer to turn it off with the password and a code

### Requirement: Address of the visitor
Limits and events SHALL use the address that the nearest proxy saw. A visitor SHALL NOT be able to choose it with a header. If the address is not clear, that of the proxy SHALL count.

#### Scenario: Invented address
- **WHEN** a visitor sends an own `X-Forwarded-For`, and the proxy adds the real address to it
- **THEN** the real address counts

### Requirement: Limited attempts
The server SHALL limit wrong passwords for each account and for each address, wrong codes and wrong setup codes. Strangers SHALL NOT be able to lock a user out of a device on which the account was used before. Checking passwords SHALL NOT block other requests, and the answer SHALL NOT tell whether an account exists.

#### Scenario: Guessing
- **WHEN** somebody tries an eleventh password for an account within a minute
- **THEN** the server answers that there were too many attempts, even if the password is right

#### Scenario: Many accounts
- **WHEN** one address tries passwords for many accounts
- **THEN** it is refused after 30 within a minute, and others can still log in

#### Scenario: Own device
- **WHEN** strangers have used up the attempts for an account
- **THEN** its user can still log in on a device on which that worked before

#### Scenario: Many attempts at once
- **WHEN** sixty wrong logins arrive at the same time
- **THEN** the application still answers users who are logged in

### Requirement: Devices and events
A user SHALL see the devices that are logged in, SHALL be able to log out each of them or all others, and SHALL be told about a login from a new device. The list SHALL tell the app for phones from a browser, and name the model of an Android phone. A user SHALL also be told about a changed password, a used recovery code and a second factor that was turned off, unless it happened on the same device. A user SHALL see what happened to the own account within 180 days, and the owner what happened to all.

#### Scenario: New device
- **WHEN** somebody logs in to the account from another device
- **THEN** the devices of the user say so until the user confirms the message or has seen each new device in the current list

#### Scenario: Settings opened for another reason
- **WHEN** the user opens and closes Settings while the new devices are below the visible part of the dialog
- **THEN** the message and the new marks stay

#### Scenario: Looking at the devices
- **WHEN** all new devices have come into view in the dialog opened from the message, in Settings or on the Devices page
- **THEN** the message goes away after the server confirms the list, and the marks stay in the open list
- **AND** if the message also reports changes to the login, it stays until the user confirms it

#### Scenario: Outdated device list
- **WHEN** the list is still loading, fails to refresh or no longer matches the new devices on the server
- **THEN** the list confirms nothing, including any changes to the login that arrived meanwhile

#### Scenario: Login while Arciva is open
- **WHEN** somebody logs in from another device while the user has Arciva open
- **THEN** the message appears with the next page or when the user comes back to the window, without a reload, and the server is asked at most once a minute

#### Scenario: Not sure who it was
- **WHEN** a user closes this message without an answer
- **THEN** nothing is confirmed, the message covers nothing meanwhile, and the next visit shows it again

#### Scenario: Password changed elsewhere
- **WHEN** the password was changed on another device, and the user logs in on this one
- **THEN** the application says so until the user confirms it

#### Scenario: Lost phone
- **WHEN** a user logs out the phone in the settings of the computer
- **THEN** the next request of the phone is refused

#### Scenario: Another account
- **WHEN** a user asks for the devices or events of another account
- **THEN** the user gets none of them

### Requirement: Logout in the app for phones
A logout SHALL count from the tap on, also if the app ends before the server has heard of it. The app SHALL then show nothing of the account at its next start, with or without a connection, and SHALL NOT back up or download with its login. It SHALL end the login on the server as soon as there is a connection. Changes that were not sent SHALL wait for the next login of the same account. If the server does not end the login while the app is open, the user SHALL see that, and SHALL stay logged in. A login and a logout SHALL be kept at once, so that an app that ends right after it does not forget it. An answer to a question from before a logout SHALL NOT log anybody in, and nothing of it SHALL be kept.

#### Scenario: The app ends right after the tap
- **WHEN** a user taps on "Log out", the app is ended at once, and is opened without a connection
- **THEN** it shows the way back to login and nothing of the account, waiting for the server before asking for a password

#### Scenario: The connection is back
- **WHEN** the same app has a connection again
- **THEN** it ends the login on the server, before anybody can log in

#### Scenario: No connection during the logout
- **WHEN** a user logs out without a connection, and the app stays open
- **THEN** it says that this did not work, and the account stays

#### Scenario: An answer comes after the logout
- **WHEN** the app has asked who is logged in, and the answer comes only after a logout
- **THEN** the app still shows the login, and knows no account

### Requirement: Warning without encryption
The page to log in or create the first account SHALL warn if the connection to the server is not encrypted and does not stay on this computer. The app SHALL use the address of the selected server for this check.

#### Scenario: Plain HTTP in a browser or the app
- **WHEN** a browser or the app connects to a server over plain HTTP on the local network
- **THEN** the login and first account forms warn that others in the network can read the password
- **AND** the warning also appears when the app loads the page from `arciva://server`

#### Scenario: Encrypted connection
- **WHEN** a browser or the app connects to the server over HTTPS
- **THEN** neither form shows the warning

### Requirement: Readable errors
Errors of the server SHALL be shown as sentences, not as data. The cursor SHALL go to the field that has to be corrected.

#### Scenario: An entry in an account form is refused
- **WHEN** the server identifies one entry to correct, such as a new password that is easy to guess or an email address already in use
- **THEN** the form keeps all entries, focuses that field and gives it the message below it as its accessible description
- **AND** the error clears when the user edits that field

#### Scenario: No entry to correct
- **WHEN** a refusal cannot be attributed to a field in the account form
- **THEN** the form keeps the entries and shows the message once above the buttons without marking any field as invalid

#### Scenario: Wrong password
- **WHEN** a user logs in with a wrong password
- **THEN** the page shows "Wrong email or password."

#### Scenario: Wrong setup code
- **WHEN** a user creates the first account with a wrong setup code
- **THEN** the page says so, the cursor is in the field of the setup code, and the password stays

### Requirement: Stay logged in
A device SHALL stay logged in as long as it is used at least every two weeks, and for 90 days at most.

#### Scenario: Used every week
- **WHEN** a device opens the application every week
- **THEN** it has to log in again only after 90 days

#### Scenario: Stolen login
- **WHEN** 90 days have passed since the login
- **THEN** the login no longer works, however often it was used

### Requirement: Fluent log in
The log in page SHALL accept what a password manager fills in, SHALL be able to show the password, and SHALL be ready for the next attempt after a wrong password.

#### Scenario: Password manager
- **WHEN** a password manager fills the fields without an input event
- **THEN** the button logs in
