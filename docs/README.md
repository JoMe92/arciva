# Documentation

The pages for users are also a website with search: <https://jome92.github.io/arciva/>.

## Using Arciva

- [User guide](user-guide/README.md): start on Android or sign in to a server, then choose, edit and export photos
  - [What Arciva can do](user-guide/overview.md)
  - [Projects](user-guide/projects.md)
  - [Importing photos](user-guide/importing.md)
  - [Switching from another app](user-guide/switching.md)
  - [Library, similar photos and trash](user-guide/library.md)
  - [Viewing and choosing](user-guide/choosing.md)
  - [Editing](user-guide/editing.md)
  - [RAW photos](user-guide/raw.md)
  - [Analog photography](user-guide/film.md)
  - [Color charts and lookup tables](user-guide/color-profiles.md)
  - [Suggestions and AI](user-guide/suggestions.md)
  - [Exporting](user-guide/exporting.md)
  - [Arciva on the phone](user-guide/phone.md)
  - [Several devices](user-guide/devices.md)
  - [Keyboard shortcuts](user-guide/shortcuts.md)
  - [Questions and problems](user-guide/faq.md)

## Running a server

- [Desktop application](desktop.md): Windows, Linux and WSL, without Docker
- [Several computers in detail](helpers.md): how a faster computer helps a small server
- [Installation](installation.md): Linux, Raspberry Pi and Windows
- [Set up the AI](ai-setup.md): Claude Code or Codex on Windows, macOS and Linux
- [Configuration](configuration.md): all settings, where data is stored, HTTPS
- [A server on the internet](public-server.md): Hetzner, Fly.io, and how to check it
- [Gallery host](gallery-host.md): shows galleries for clients on the internet
- [Originals on a NAS or another drive](network-storage.md): connect it, move the photos there
- [Originals at home, Arciva somewhere else](home-storage.md): a rented server, and a NAS at home
- [Backup](backup.md): what is saved every night, and how another computer takes over
- [Operations](self-hosting.md): updates, backup, restore, passwords, logs, problems

## Developing

- [Development setup](backend/dev-guide.md)
- [Running without containers](operations/local-infra.md)
- [Frontend](frontend/setup.md) and [HTTPS on your development machine](frontend/dev-https.md)
- [Languages of the interface](frontend/languages.md): write texts, translate them, add a language
- [HTTP API](backend/api.md)
- [Export service](backend/export-service.md)
- [App for Android](mobile/android.md)
- [App for iPhone](mobile/ios.md)
- [Contributing](contributing/conventions.md): commits, checks, CI, releases
- [Rules for coding agents](Agents.md)
- [Website of the user guide](../website/README.md)
- [PWA test checklist](pwa-qa-checklist.md)

## Understanding the code

- [Architecture overview](architecture/arc42.md) and [decision records](architecture/adrs/README.md)
- [Large libraries with 50,000 and 200,000 photos](architecture/large-libraries/README.md) (measurements, design and implementation tasks)
- [Learning hub](learning/README.md): short introductions to the technologies used
- [Specifications](../openspec/specs): what the application must do, one folder per topic
- [Comparison with Lightroom and Capture One](feature-comparison.md): what is missing, and in which order it comes
- [Design system](design-system/README.md) with guides to [designing a task](design-system/designing.md) and [using the interface with agents](design-system/agents.md)
