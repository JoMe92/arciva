# PWA test checklist

Go through this list after changes to the manifest, the service worker, the icons or sharing. Serve the app as described in [HTTPS on your development machine](frontend/dev-https.md). Before you start, remove old service workers in the browser tools under Application → Service Workers.

## Desktop Chrome

- [ ] Application → Manifest shows no errors, and the name, colours and icons are right.
- [ ] The maskable icon is not cut off.
- [ ] `sw.js` is active after the first load.
- [ ] Offline, a reload shows Arciva and not the error page of the browser.
- [ ] A new build is taken over after a reload.

## Android Chrome

- [ ] The offer to install appears, can be dismissed, and installs the app.
- [ ] The app starts from the icon without browser bars.
- [ ] Sharing photos from the gallery offers Arciva, which asks for a destination and imports them.
- [ ] An export can be passed on with the share sheet.

## iPhone Safari

- [ ] The hint explains Share → Add to Home Screen, and can be dismissed.
- [ ] The app starts from the icon without browser bars.
- [ ] Nothing is hidden behind the notch or the home indicator.

## In the installed app

- [ ] `/`, `/library` and `/projects/:id` open directly and after a reload.
- [ ] Login survives closing the app.
- [ ] An import and an export finish. API responses are not served from the cache.
