# Choosing Phone or Cloud on Android

## The decision

Open the existing on-device library at its own origin. This follows the [Android guidance for offline-first apps](https://developer.android.com/topic/architecture/data-layer/offline-first). The gallery and local database can answer reads and keep edits without a server round trip. The existing editor and JPEG export work there. No server API changes are needed.

The filter for photos kept offline cannot open a camera file that has never been cached. A backup rule can upload an album. Disconnecting would discard the saved session and can involve a decision about moving work. None of those actions expresses a temporary choice of library.

## Entry and return

- Show the active choice in Projects, Library and This phone. Offer a shortcut from startup, connection failure and login, including the second factor. A server outage never changes the library by itself.
- Phone uses the standalone origin, local projects and album choices, initially the camera. Keep the existing Android permission prompt and selection controls. Android can [limit access to selected photos](https://developer.android.com/about/versions/14/changes/partial-photo-video-access), so the gallery is read again on return to the foreground.
- Cloud returns to the saved origin. A valid session remains valid and an expired one still requires login. The [WebView cookie store](https://developer.android.com/reference/android/webkit/CookieManager) retains the session. No cookie enters JavaScript settings or the phone origin.
- Without a configured server there is no second library to switch to. Existing setup and Arciva Local stay as they are.

## Boundaries

Persist the source alongside the configured server. Treat a parked connection as unavailable for requests, gallery ownership and background work. Recreate the WebView to apply the local content policy, network block and [WebView proxy](https://developer.android.com/reference/androidx/webkit/ProxyController) before loading the page. Invalidate old responses and reject calls from the outgoing page. Leave the account cache on disk. Existing transfers already outside the app can finish.

Wait for the local outbox, even offline. Abort on a storage failure if neither the database nor the browser can keep an edit. Preserve separate MediaStore associations per scope in SQLite. Switching never grants backup permission, transfers projects, or signs anyone out. A shared phone still needs the app lock or logout for privacy.

The cost is a short page restart and a return to Projects. It keeps the old account's UI and history out of the other library. Opening the gallery at a new origin also prevents a cloud filter from hiding the camera album.
