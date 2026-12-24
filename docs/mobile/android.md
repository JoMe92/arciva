# App for Android

In work, and not published yet. It shows the interface of Arciva, connects with a server, and shares and saves exported files. Backup of the phone and work without a connection come later, see the [plan](../../openspec/changes/mobile-app/tasks.md).

[ADR-0011](../architecture/adrs/ADR-0011-mobile-app.md) explains how it is built.

| Folder or file | Content |
| --- | --- |
| `frontend/` | The interface, the same as in the browser |
| `frontend/src/shared/native.ts` | What the interface uses of the app |
| `mobile/android/` | The app, in Kotlin with [Capacitor](https://capacitorjs.com) |

## Get it from GitHub

The workflow `android.yml` builds the app for every pull request that changes it. Open its run and download `arciva-debug-apk`. Each run signs with another key, so remove an older one from the device first.

## Build it

You need JDK 21 and the Android SDK 37 on an x64 computer or a Mac. The build tools of Android do not run on a Raspberry Pi.

```bash
pnpm --filter ./frontend build
cd mobile/android
./gradlew assembleDebug
adb install app/build/outputs/apk/debug/app-debug.apk
```

`adb` also works on a Raspberry Pi, with an app from GitHub.

## Checks

```bash
./gradlew lintDebug testDebugUnitTest
./gradlew connectedDebugAndroidTest   # needs a device or an emulator
```
