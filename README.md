# Arciva

Arciva is a self-hosted photo archive and editor that is organised around projects. You import photos from a camera, computer or phone, choose the best ones, edit them, and export the result. Everything runs on your own machine, in the browser, on desktop and phone.

![A project in Arciva](docs/user-guide/images/project-grid.webp)

**[Read the user guide](https://jome92.github.io/arciva/)** with pictures of every function.

**Status: alpha.** Releases can change the API and the database. Back up before you update.

## What it does

- **Projects and library.** Group photos into projects with client, description and tags. One photo can be in several projects without being stored twice. The library shows all photos of your account, also on a map and in smart albums that fill themselves.
- **Import.** JPEG, PNG, TIFF, HEIC, AVIF, WebP, GIF, BMP, common RAW formats and videos, also as a folder with everything in it. Uploads run in the background, exact duplicates are recognised, and RAW and JPEG of the same shot are stacked.
- **Choosing.** Stars, colour labels, pick and reject, filters, side-by-side comparison of up to four photos, stacks, versions, slideshow, and a view for similar photos. Merge photos to HDR or a panorama.
- **RAW.** Files of all common cameras, developed with lens correction and the looks of Fujifilm, Sony, Canon and Nikon. Calibrate your camera with a ColorChecker, or make a profile of the film you use.
- **Lookup tables.** Use `.cube`, `.3dl` and HaldCLUT files, and make your own from edits and films.
- **Editing.** Crop, exposure, levels, curves, colour grading, HSL, black and white, layers with masks, repairs, detail, grain, vignette, geometry, automatic corrections and your own looks. Edits never change the pixels of the original.
- **Analog photography.** Develop scans of negatives: invert them, find the picture, choose a profile, and add camera and film. If you only take digital photos, the tools for it stay hidden.
- **People and things.** Find a person, an animal or a thing again. This runs on your own machine and is off until you turn it on.
- **AI, if you want it.** Choose Claude Code or OpenAI Codex for your account. With your own plan you get descriptions, suggested ratings, search by meaning and an assistant that works in Arciva for you. [What it does and what is sent](docs/user-guide/suggestions.md).
- **Export and share.** JPEG, TIFF, PNG or AVIF, print layouts, contact sheets, social media images, collages, photo books and films. Share a gallery by link, in which others choose photos. Let clients rate photos and mark places that need work. [Read and resolve requests](docs/user-guide/exporting.md#client-comments-in-a-project) while editing. A [gallery host](docs/gallery-host.md) can serve the gallery on the internet.
- **Your data.** Download all originals, back up a project as one file, and keep the originals on a NAS if you like.
- **Phone.** Swipe through photos, and edit them with your thumb. The [app for Android](docs/user-guide/phone.md#app-for-android) also backs up the photos of the phone, and works without a connection.
- **Accounts.** Each account has its own library, and can have a second factor and see the devices that are logged in.

## Ways to run Arciva

| Where | How |
| :--- | :--- |
| Windows or Linux computer you work at | [Desktop application](docs/desktop.md), in its own window |
| Raspberry Pi or server without a screen | [Docker](docs/installation.md), or [`arciva serve`](docs/desktop.md#without-a-screen) |
| WSL | [`arciva serve`](docs/desktop.md#wsl) or Docker |
| Phone or tablet, also iPhone | [Android app](docs/user-guide/phone.md#use-it-on-this-phone) on its own, or connect the app or browser to a server |

## Get started

| I want to… | Read |
| --- | --- |
| Install Arciva on a server | [Installation](docs/installation.md) |
| Use it on one computer | [Desktop application](docs/desktop.md) |
| Set up Claude Code or Codex for the AI | [Set up the AI](docs/ai-setup.md) |
| See everything it can do | [What Arciva can do](docs/user-guide/overview.md) |
| Learn to use it | [User guide](docs/user-guide/README.md) |
| Change settings of the server | [Configuration](docs/configuration.md) |
| Update, back up or repair a server | [Operations](docs/self-hosting.md) |
| Work on the code | [Development setup](docs/backend/dev-guide.md) |
| Find everything else | [Documentation index](docs/README.md) |

## How it is built

A FastAPI backend serves the API and the built React app from one container. A second container of the same image processes photos in the background. PostgreSQL (or SQLite) holds the metadata, Redis the job queue, and a normal folder the photos. Image processing is written in Rust and shares its renderer with the browser preview. See the [architecture overview](docs/architecture/arc42.md).

```text
backend/    FastAPI app, background worker, tests
frontend/   React app (installable PWA)
native/     Rust image pipeline, used from Python
mobile/     App for Android, and the beginning of one for iPhone
packaging/  Desktop application for Windows and Linux
deploy/     Docker Compose files and settings template
openspec/   Specifications of the current behaviour, and past changes
docs/       Documentation
website/    Turns the user guide in docs/ into the website
tools/      Helpers for checks, camera profiles, models and packages
```

## Contributing

Read [Contributing](docs/contributing/conventions.md). The repository is public: never commit your own photos, or screenshots that show them.

## Fujifilm profile credits

Arciva derives colour differences between Fujifilm film simulations from the X-T4 measurements published by [LightCraft](https://github.com/storytold/lightcraft). Thanks to [@JackalCOB](https://github.com/JackalCOB/fuji-look-charts) for measuring the X-T4 with synthetic colour charts, to Paul Pound for the X-T5 profiles used for comparison, and to the LightCraft contributors for publishing the data. See the [sources and MIT license](native/src/LightCraft-LICENSE.txt).

## License

MIT, see [LICENSE](LICENSE).
