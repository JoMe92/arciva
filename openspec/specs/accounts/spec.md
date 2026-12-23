# accounts Specification

## Purpose
Who may use the server, and how accounts are protected.

## Requirements

### Requirement: Closed sign-up
The login page SHALL offer to create an account only as long as the server has none. Later accounts SHALL be created by a user who is logged in. Each account SHALL see its own photos only.

#### Scenario: New server
- **WHEN** a browser opens a server without accounts
- **THEN** it offers to create the first account

#### Scenario: Server in use
- **WHEN** a browser opens a server with an account
- **THEN** it offers the login only, and a request to sign up is refused

#### Scenario: Second account
- **WHEN** a logged in user adds an account in the settings
- **THEN** the new account can log in and has an empty library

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
- **THEN** nothing changes and the form says so

### Requirement: Forgotten password
Somebody with access to the server SHALL be able to set a new password for an account with a command.

#### Scenario: Forgotten
- **WHEN** the command sets a new password
- **THEN** the account can log in with it and all its devices are logged out

### Requirement: Limited attempts
After ten wrong passwords for an email address, the server SHALL refuse further attempts for it for one minute. Checking a password SHALL not block other requests, and the answer SHALL not tell whether an account exists.

#### Scenario: Guessing
- **WHEN** somebody tries an eleventh password within a minute
- **THEN** the server answers that there were too many attempts, even if the password is right

### Requirement: Readable errors
Errors of the server SHALL be shown as sentences, not as data.

#### Scenario: Wrong password
- **WHEN** a user logs in with a wrong password
- **THEN** the page shows "Wrong email or password."

### Requirement: Stay logged in
A device SHALL stay logged in as long as it is used at least every 90 days.

#### Scenario: Used every week
- **WHEN** a device opens the application every week
- **THEN** it never has to log in again

### Requirement: Fluent log in
The log in page SHALL accept what a password manager fills in, SHALL be able to show the password, and SHALL be ready for the next attempt after a wrong password.

#### Scenario: Password manager
- **WHEN** a password manager fills the fields without an input event
- **THEN** the button logs in
