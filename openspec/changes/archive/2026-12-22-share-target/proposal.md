## Why

A walkthrough of the import at 360×640 and 390×844 showed that the most important action of a new project is hidden on a phone: "Import Photos" is on the "Project" tab, below name, description, client, tags and totals, and needs scrolling. The grid, where a user looks for it, offers nothing.

Photos are usually picked in the gallery of the phone. From there, every other photo app can be reached with "Share", Arciva cannot.

The installed app is also locked to portrait, although every screen has a landscape layout.

## What Changes

- The photo grid of a project gets an import button on phones, next to "Select".
- The installed app appears in the share menu of Android. A page shows the shared photos and asks where they go: only to the library, to a project, or to a new project.
- Shared photos wait on the device until they are imported, also while the user signs in.
- The library uploads up to three photos at the same time, as projects do.
- The installed app follows the rotation of the device.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `photo-import`: import from the grid and from other apps.

## Impact

Web manifest, a small script in the service worker, a page `/share`. No change to the server. iOS does not offer web apps in its share menu.
