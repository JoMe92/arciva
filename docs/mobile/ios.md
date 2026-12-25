# App for iPhone

In work, and not published yet. It shows the interface of Arciva, connects with a server, and shares and saves exported files. It runs on iOS 16 and later, also on an iPad. It cannot back up photos yet, see the [plan](../../openspec/changes/mobile-app/tasks.md). Until then, [install Arciva from Safari](../user-guide/README.md).

[ADR-0012](../architecture/adrs/ADR-0012-mobile-app.md) explains how it is built, and what is different from the [app for Android](android.md).

| Folder or file | Content |
| --- | --- |
| `frontend/` | The interface, the same as in the browser |
| `frontend/src/shared/native.ts` | What the interface uses of the app |
| `mobile/ios/Core/` | What does not need iOS: the address of the server, and which request goes where |
| `mobile/ios/App/` | The app |
| `mobile/ios/project.yml` | The project for Xcode is made from it |

| File in `App/` | Task |
| --- | --- |
| `PageController.swift` | Shows the interface. Links to other pages open in the browser, files of the server are downloaded and shared. |
| `PageSource.swift` | Answers all requests of the interface: with files of the app, or with what the server says |
| `Bridge.swift` | Passes calls of the interface to the plugins |

- The interface has the address `arciva://server`. The app sends its requests to the real address, with the login, which the interface never sees.
- WebKit loses files that a page sends to an app. So the interface sends their bytes instead, and large files in parts of 8 MB.
- Without HTTPS, the app asks the server who it is before it sends the login, as the [app for Android](android.md) does (`ServerIdentity.swift`).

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

The workflow `ios.yml` does this too, and tests the app in a simulator. Its pictures and results are in `iphone-reports`.
