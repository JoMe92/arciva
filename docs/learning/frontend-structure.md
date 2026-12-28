# Frontend folder structure

```text
frontend/
├── index.html
├── gallery.html         Page for visitors of a gallery
├── vite.config.ts       Build, development server, PWA
├── vite.gallery.config.ts  Build of the page for visitors
├── vitest.config.ts     Tests
├── postcss.config.js    Loads Tailwind 4 (there is no tailwind.config.js)
├── public/              Icons and other fixed files
└── src/
    ├── main.tsx         Start, service worker
    ├── index.css        Colours, theme, global styles
    ├── app/             App.tsx with the routes, pages.ts loads the pages
    ├── pages/           One file for each page: projects, library, map, trash …
    ├── features/
    │   ├── agent/       Assistant
    │   ├── ai/          Descriptions, suggested ratings, search by meaning
    │   ├── auth/        Login, accounts
    │   ├── color/       Color charts, profiles
    │   ├── creations/   Collages, books, films
    │   ├── devices/     Computers that help, storage at home
    │   ├── galleries/   Shared galleries
    │   ├── hub/         Library: grid, filters, viewer, import
    │   ├── moving/      Switching from another app
    │   ├── phone/       What only the app for phones has
    │   ├── projects/    Helpers for the list of projects
    │   ├── things/      People and things
    │   └── workspace/   A project: grid, detail, editing, export
    ├── design-system/   Tokens, classes for controls, page that shows all elements
    ├── visitor/         What visitors of a gallery see, on this server and on the gallery host
    ├── locales/         Translations
    ├── components/      Parts used in several places, and dialogs in modals/
    └── shared/          Requests in api/, hooks, icons, theme
```

## Where does it belong?

- Used by **one** area: in its folder under `features/`.
- Used by **several** areas and visible: in `components/`.
- A request to the server: in `shared/api/`.
- Other shared code: in `shared/`.

Tests are next to the file they test, as `Name.test.tsx`.

## The workspace

`features/workspace/ProjectWorkspace.tsx` holds the state of an open project. The visible parts are in `components/`. In the edit panel, `components/parts/` has a file for each part, such as Light, with its tools, and `components/tools/` has the tools. They get what they share from `components/editContext.ts`. `quickFixState.ts` describes all edits, with a module for each topic in `edits/`. The folder `worker/` runs the renderer in a web worker, so that the page stays responsive.

## Add a page

1. Create the component in `src/pages/`.
2. Add it to `src/app/pages.ts` and the route to `src/app/App.tsx`.
3. Check it on a phone, on a desktop, and in the dark theme.
