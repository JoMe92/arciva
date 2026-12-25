# App for Android

In work, and not published yet. It shows the interface of Arciva, connects with a server, and shares and saves exported files. It backs up the photos of the phone, shows them in the library, frees up space, and imports memory cards and drives. Work without a connection comes later, see the [plan](../../openspec/changes/mobile-app/tasks.md).

[ADR-0012](../architecture/adrs/ADR-0012-mobile-app.md) explains how it is built.

| Folder or file | Content |
| --- | --- |
| `frontend/` | The interface, the same as in the browser |
| `frontend/src/shared/native.ts` | What the interface uses of the app |
| `mobile/android/` | The app, in Kotlin with [Capacitor](https://capacitorjs.com) |

## Backup of the phone

Turn it on in the settings of Arciva. The code is in `mobile/android/…/backup/`:

| File | Task |
| --- | --- |
| `Sender.kt` | Computes checksums, asks the server what is new, sends only that, and goes on after a break. Knows nothing of Android, so that other sources can use it. |
| `PhoneMedia.kt` | Photos and albums of the phone. Reads the original files with their place. |
| `BackupLog.kt` | What the server has of each file, for each server and account |
| `BackupWorker.kt` | One run |
| `BackupSchedule.kt` | Runs after new photos, every six hours, and when the app opens |

- The login is that of the interface. If it ends, the backup waits for the next login.
- If the app is closed, Android gives a run about ten minutes. A long backup goes on in the next one. While the app is open, it runs without a break.
- Without HTTPS, the app asks the server who it is before it sends the login, and again in each other network or after ten minutes (`ServerIdentity.kt`). The key comes from the first answer. If another device has the address, the backup waits and the interface shows a message. After a change of `SECRET_KEY`, choose the server again on the login page.
- Photos that were deleted on the server are not sent again, and the backup deletes nothing on the phone.

## Photos of the phone in the library

While the backup is on, the library shows photos that wait for it with **On phone**. Tap one to see it, to open it in the gallery, or to back it up now. The code is in `mobile/android/…/phone/`:

| File | Task |
| --- | --- |
| `PhonePictures.kt` | Answers `/_phone/image/<id>` in the WebView with a photo of the phone. Such an address never leaves the device. |
| `PhonePlugin.kt` | Which photos wait, which are on the server, and the question of Android before photos are deleted |
| `SpaceOnPhone.kt` | Asks the server whether it still has each file |

**Free up space** in the settings of the backup deletes photos from the phone that are on the server. It needs Android 11 or later. Photos stay if they were changed after the backup, or if they are in the trash of the server.

## Memory cards and drives

Connect the card or drive, open the import, and choose "Memory card or drive". Android then asks for a folder. The root of an SD card cannot be chosen since Android 11, so choose `DCIM`. The code is in `mobile/android/…/card/`:

| File | Task |
| --- | --- |
| `Card.kt` | Photos and videos in all folders of the card |
| `CardWorker.kt` | One import, directly or over the phone |
| `PhoneCopies.kt` | Copies into `DCIM/Arciva/<project>`, and compares each copy with the card |

- **Directly:** the files are read from the card and sent with the `Sender` of the backup.
- **Copied first (Android 10 and later):** the card can be taken out after the copies. The backup sends them later, also if it is off for all other photos, and puts them into the project.
- If the card is pulled out, the import stops and goes on where it was. Nothing on the card is ever changed.
- Debug builds have a `TestCard`, because an emulator has no slot for a card. Users do not see it.

## Get it from GitHub

The workflow `android.yml` builds the app for every pull request that changes it. Open its run and download `arciva-debug-apk`. Each run signs with another key, so remove an older one from the device first.

## Signed app

Android updates an app only if the new version has the same key. So releases need one key for all of them, which only the owner of the repository has:

```bash
keytool -genkeypair -keystore arciva.keystore -storetype PKCS12 -alias arciva \
  -keyalg RSA -keysize 4096 -validity 10000 -dname CN=Arciva
base64 -w0 arciva.keystore | gh secret set ANDROID_KEYSTORE
gh secret set ANDROID_KEYSTORE_PASSWORD
```

Keep the file and its password in a safe place outside of the repository. Without them, nobody can update the installed app: users would have to remove it first.

With the two secrets, `android.yml` attaches `arciva-android.apk` to each GitHub release. If it is started by hand, the app is in `arciva-apk`. Without them, it only builds the version for tests.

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
