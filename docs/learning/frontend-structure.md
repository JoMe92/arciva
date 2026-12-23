# Frontend folder structure

```text
frontend/
├── index.html
├── vite.config.ts       Build, development server, PWA
├── vitest.config.ts     Tests
├── postcss.config.js    Loads Tailwind 4 (there is no tailwind.config.js)
├── public/              Icons and other fixed files
└── src/
    ├── main.tsx         Start, service worker
    ├── index.css        Colours, theme, global styles
    ├── app/             App.tsx with the routes, pages.ts loads the pages
    ├── pages/           Projects, Library, Similar, Trash, Share
    ├── features/
    │   ├── auth/        Login, accounts
    │   ├── hub/         Library: grid, filters, viewer, import
    │   ├── projects/    Helpers for the list of projects
    │   └── workspace/   A project: grid, detail, editing, export
    ├── design-system/  Tokens, classes for controls, page that shows all elements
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

`features/workspace/ProjectWorkspace.tsx` holds the state of an open project. The visible parts are in `components/`. `quickFixState.ts` describes all edits. The folder `worker/` runs the renderer in a web worker, so that the page stays responsive.

## Add a page

1. Create the component in `src/pages/`.
2. Add it to `src/app/pages.ts` and the route to `src/app/App.tsx`.
3. Check it on a phone, on a desktop, and in the dark theme.
