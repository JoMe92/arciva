# Accounts

## Why

The walkthrough of the login and the menus showed:

- Anybody who can reach the server can create an account on it and fill its disk.
- A password can never be changed, and a lost phone stays logged in for two weeks.
- The app does not show which account is logged in.
- A wrong password is answered with `{"detail":"Invalid email or password"}`. Other errors look the same.
- Passwords can be tried without limit, and each try uses 100 MB of memory and blocks all other requests for its duration.

## What Changes

- Only the first account can be created on the login page. After that, a logged in user adds accounts in the settings.
- The settings show the account and change its password, which logs out all other devices.
- After ten wrong passwords for an email address, the login pauses for a minute. Passwords are checked beside the other requests.
- Errors of the server are shown as sentences.

## Impact

- Specs: `accounts` (new)
- Code: `routers/auth`, `security`, `AuthGate`, `GeneralSettingsDialog`, all API modules
- Existing accounts keep working. A second account now needs somebody who is logged in.
