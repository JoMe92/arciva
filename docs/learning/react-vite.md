# React and Vite

The web app uses [React](https://react.dev/) with TypeScript, and [Vite](https://vite.dev/) to develop and build it. For the setup, see [Frontend setup](../frontend/setup.md).

## Data from the server

[TanStack Query](https://tanstack.com/query/latest) loads data, keeps it, and refreshes it. The requests themselves are functions in `src/shared/api/`. Simplified:

```tsx
const { data: looks, isError } = useQuery({
  queryKey: ['looks'],
  queryFn: listLooks,
})
```

The `queryKey` names the data. After a change, mark it as outdated, and every component that shows it is refreshed:

```tsx
queryClient.invalidateQueries({ queryKey: ['looks'] })
```

Do not copy server data into `useState`. It would become outdated.

## Styling

[Tailwind](https://tailwindcss.com/docs) provides classes for layout and spacing. Colours come from CSS variables in `src/index.css`, which change with the theme:

```tsx
<div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--text)]">
```

A fixed colour such as `bg-white` would stay white in the dark theme.

## Many photos

A project can contain thousands of photos. The grids only create elements for those on or near the screen. Keep this in mind when you change them: work done per photo adds up quickly on a phone.

The library can have hundreds of thousands. After the first page, a long list arrives as `LightPhoto` objects (`features/hub/lightPhotos.ts`), which only know the date, the kind and the pair. `useKnownTile` loads the details of a tile while it is shown. Code that needs a name or a picture gets it from `knownPhoto`, and `isUnknown` says that it is not there yet.

## Heavy work

Rendering edits happens in a web worker. The page sends the settings and receives the image, and stays responsive in between.

## Installable app

`vite-plugin-pwa` creates the manifest and the service worker during the build. The service worker keeps the app itself, but never the answers of the API. In development it is off. See [HTTPS on your development machine](../frontend/dev-https.md).
