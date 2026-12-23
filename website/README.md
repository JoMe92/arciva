# Website

The user documentation at <https://jome92.github.io/arciva/>. The texts and pictures are in [`docs/`](../docs), so that the guide exists only once. This folder contains what turns them into a website in the style of Arciva. The colours are read from `frontend/src/index.css`.

```bash
cd website
npm ci
npm run preview     # http://localhost:4400
npm test            # checks links, sections and pictures
```

- **Change a text:** edit the Markdown file in `docs/`, then run the preview again.
- **Add a page:** add it to `pages.mjs`. Links to files without a page lead to GitHub.
- **Add a picture:** save it as WebP in `docs/user-guide/images/` and write `![Description](images/name.webp "Caption")`. Several pictures in one paragraph stand side by side.
- **Start page:** `home` in `theme/layout.mjs`.

The workflow `website.yml` publishes the website after each change on `main`, and checks it in pull requests.

## Screenshots

Only use a test library with free photos, never photos of users: the repository is public. The [list of photos](../docs/user-guide/images/README.md) names their sources. The pictures were taken with a window of 1360 × 850 and 390 × 844 pixels.
