# App for iPhone

In work, and not published yet. It shows the interface of Arciva, connects with a server, shares and saves exported files, backs up the photos of the device, works without a connection, and imports from memory cards and drives. It runs on iOS 16 and later, also on an iPad. Nobody has checked it on a device yet, see the [plan](../../openspec/changes/mobile-app/tasks.md). Until then, [install Arciva from Safari](../user-guide/README.md).

[ADR-0012](../architecture/adrs/ADR-0012-mobile-app.md) explains how it is built, and what is different from the [app for Android](android.md).

| Folder or file | Content |
| --- | --- |
| `frontend/` | The interface, the same as in the browser |
| `frontend/src/shared/native.ts` | What the interface uses of the app |
| `mobile/ios/Core/` | What does not need iOS: the address of the server, which request goes where, and how files are sent |
| `mobile/ios/App/` | The app |
| `mobile/ios/project.yml` | The project for Xcode is made from it |

| File in `App/` | Task |
| --- | --- |
| `PageController.swift` | Shows the interface. Links to other pages open in the browser, files of the server are downloaded and shared. |
| `PageSource.swift` | Answers all requests of the interface: with files of the app, or with what the server says |
| `Bridge.swift` | Passes calls of the interface to the plugins |
| `Backup/` | The photos of the device, and the backup |
| `Card/` | The import from memory cards and drives |
| `Offline/` | What the app keeps for times without a connection |
| `Lock/` | The lock of the app |

- The interface has the address `arciva://server`. The app sends its requests to the real address, with the login, which the interface never sees.
- WebKit loses files that a page sends to an app. So `Bridge.swift` sends their bytes instead, for `XMLHttpRequest` and `fetch`, and the interface sends large files in parts of 8 MB.
- Without HTTPS, the app asks the server who it is before it sends the login, as the [app for Android](android.md) does (`ServerIdentity.swift`).

## Backup

It works like that of the [app for Android](android.md): only what the server does not know is sent, a break costs at most 8 MB, and what the user deleted in Arciva is not sent again.

- There are no rules with projects yet. The user chooses albums and whether mobile data may be used, for all photos together, and the photos go into the library. For another account than that of the backup, the interface hides its state (`backupFor` in `frontend/src/shared/backup.ts`).
- It runs while the app is open, for a moment after it was closed, and when iOS gives it time. iOS decides when that is, usually at night while the device charges. If the user closes the app by swiping it away, iOS does not start it in the background.
- Files are sent as they were taken. If a photo has a RAW file as well, both are sent. Photos that are only in iCloud are loaded first.
- If a file of a photo could not be sent, the whole photo waits when the user tries it again.
- **Live Photos, edited photos and bursts:** the server gets the original picture, without the film and without the changes, and only one picture of a burst. So **Free up space** never deletes these photos.
- **Free up space** deletes a photo only if the server has all its files, also the RAW file. With iCloud Photos, it then disappears from the other devices of the user as well.
- After each login and logout, a run that has begun ends, and the next one asks the server first who is logged in.
- `BackupLog` keeps what was sent as lines in a file, because iOS may end the app at any time.

## Memory cards and drives

The user chooses a folder of the card in the view of the app Files. The photos are sent directly, or copied to the device first:

- Each copy is compared with the card. The copies are in a folder of the app, which the user also finds in the app Files, and not among the photos.
- A copy is deleted as soon as the server has the photo. What the server does not want, such as a file that is too large, stays there.
- iOS stops apps soon after they were closed. So the screen stays on during an import, and the import goes on when the app is opened again.

## Without a connection

The app keeps what the server answered, and shows it again if the server does not answer. The rules are those of the [app for Android](android.md), and are in `OfflineServer`. iOS does not include these files in the backup of the device. An export uses the original if the device still has it, with up to 24 megapixels.

- Whoever logs out leaves nothing behind. An answer that arrives later is not kept, and neither is one for somebody who is not logged in any more.
- For a RAW photo with a camera profile, the server is asked first, as an update of Arciva may develop it in another way.
- Without a connection, the same signs as in the app for Android show which photos and projects open.
- With less than 500 MB of free space, no more pictures are kept. They are still shown while there is a connection.
- If there is an older answer, the app waits at most 20 seconds for the server. An error page of a proxy (502, 503 or 504) counts as no connection, but not an error that Arciva itself reports.

## Security

- **Lock:** it works as in the [app for Android](android.md#security), with Face ID, Touch ID or the code of the device. While it is on, a cover lies above the page before iOS takes the picture for the overview of open apps.
- **Scripts:** `PageRequest.withRules` writes the same Content Security Policy into the page.
- **Calls:** the page can only call the plugins that are listed in `PageController.swift`.
- **Files:** iOS encrypts them. After a start, nothing can read them before somebody has entered the code of the device.
- **Login:** the app keeps it and adds it to the requests. The page never sees it.

## Build it

You need a Mac with Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen).

```bash
pnpm --filter ./frontend build
cd mobile/ios
xcodegen generate
open Arciva.xcodeproj
```

For an iPhone, choose your team under **Signing & Capabilities**. A free Apple account is enough for your own device, but the app then has to be installed again every week. TestFlight and the App Store need the paid Apple Developer Program.

## Checks

```bash
cd mobile/ios/Core && swift test      # also on Linux
```

The workflow `ios.yml` does this too, and tests the app in a simulator. It does not run by itself at the moment, so start it by hand after a change: `gh workflow run ios.yml --ref <branch>`. Its pictures and results are in `iphone-reports`.
