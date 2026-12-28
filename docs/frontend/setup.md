# Frontend setup

React 19, TypeScript, Vite, Tailwind 4 and TanStack Query. The web app needs a running API, see [Development setup](../backend/dev-guide.md).

## Install the packages

The renderer package `@JoMe92/quickfix-renderer` comes from the GitHub registry, which asks for a token even for public packages. Create a [classic token](https://github.com/settings/tokens) with `read:packages`, and store it once:

```bash
pnpm config set @JoMe92:registry https://npm.pkg.github.com
pnpm config set //npm.pkg.github.com/:_authToken YOUR_TOKEN
pnpm install --frozen-lockfile
```

**Use pnpm 12 and Node 24**, like CI. The Docker image is built with Node 26. The Pixi environment still contains pnpm 9, which refuses the lockfile. Without `--frozen-lockfile` it rewrites the file. Do not commit such a change.

## Commands

| Command | Effect |
| --- | --- |
| `pnpm --filter ./frontend dev` | Development server on <http://localhost:5173> |
| `pnpm --filter ./frontend test --run` | Tests |
| `pnpm --filter ./frontend lint` | ESLint |
| `pnpm --filter ./frontend build` | Type check and build into `frontend/dist` |
| `pnpm --filter ./frontend build:gallery` | Build the page that visitors of a gallery see into `frontend/dist-gallery`, for the gallery host. The usual build has it as well, as `dist/gallery.html` |

## Address of the API

With the Vite server, the web app calls port 8000 of the host it was opened from. A build calls the server that delivered it. This also works from a phone in the same network. For another address, set `VITE_API_BASE_URL` in `frontend/.env.local`, with protocol and port (or only `VITE_API_PORT` for another port), and restart Vite.

## Conventions

- [Frontend structure](../learning/frontend-structure.md) explains the folders.
- Server data goes through TanStack Query, with the requests in `src/shared/api/`.
- The interface follows the [design system](../design-system/README.md). Its values are in `src/index.css` and `src/design-system/`; there is no `tailwind.config.js`. The development server shows all elements on <http://localhost:5173/design-system.html>.
- Every text passes through `t()`, and has a German translation, see [Languages](languages.md).
- Edits are previewed by the WASM renderer in a web worker, in `src/features/workspace/worker/`.
- Every change must work on a phone and on a desktop.

## Problems

| Problem | Solution |
| --- | --- |
| 401 while installing | The token is missing, expired, or lacks `read:packages`. |
| `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` | An older pnpm is in use. Install version 12. |
| Port 5173 is in use | Stop the other program. The port is fixed, because the API allows only this one. |
| The page shows no data | The API does not run on port 8000, or `VITE_API_BASE_URL` is wrong. |
