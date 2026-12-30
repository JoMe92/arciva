# UX audit

Walks through Arciva with Playwright on phone, tablet, laptop and desktop
viewports, takes a screenshot of every step and writes a `report.txt` per
viewport. The report lists horizontal overflow, controls outside the viewport,
controls that are too small to touch, page errors and failed requests. These
are the rules with the check "Audit" in
[the rules of the design system](../../docs/design-system/rules.md).

Run it against a test instance, never against your real library:

```bash
npm install --no-save playwright && npx playwright install chromium
ARCIVA_URL=http://127.0.0.1:8000 \
ARCIVA_EMAIL=demo@example.com ARCIVA_PASSWORD=... ARCIVA_PROJECT_ID=... \
  node tools/ux-audit/audit.js ux-audit-output mobile,desktop
```

The project needs at least three photos. Screenshots contain your photos, so the
output directory is ignored by Git. Do not commit it.

## What it walks through

| Viewports | Steps |
| --- | --- |
| all | login, projects, their filters, "New project", library, grid of the project, its filters, the menu "More actions" |
| `mobile`, `small`, `landscape`, `tablet` | selecting photos, export of the selection, open photo, "Edit" with "Exposure" and "Color", "Info", "Project", back to the grid, import, "Social media image" |
| `laptop`, `desktop` | detail view, the tab "Edit", export, import |

The viewports are named in `DEVICES` in `audit.js`. Without the second argument
all six run, one after the other.

## Reading the report

- `overflowX` above 0: the page scrolls sideways.
- `small`: controls below 40 px for a finger, or below 24 px for a mouse, with
  their size. A handle for resizing a panel and a link in a line of text are
  listed too. They are known and no finding.
- `offscreen`: controls that are cut by the edge of the screen.
- `FAIL step`: the step did not find its control. Either the interface has
  another name for it now, then adapt the step in `audit.js`. Or the control is
  gone, which is a finding.
- `HTTP 401 …/v1/projects` in the first line belongs to the login page and is
  expected.

A step waits 20 seconds for its control. On a slow or busy machine, set
`ARCIVA_WAIT_MS=40000`.

The walk uses the English names of the controls, so the browser of Playwright
must not be set to German.

## First visit to a shared gallery

Run `pnpm --filter ./frontend dev` and use the Playwright installation above.
In a second terminal at the repository root, run

```bash
node tools/ux-audit/visitor.js
```

The check opens `/g/layout-example` on the local Vite server and supplies
synthetic photos and gallery data in the browser. No API, login or private
link is needed. The default `ARCIVA_URL` is `http://127.0.0.1:5173`.
Only loopback addresses are accepted.

The portrait selection includes a cover, message, expiry, downloads, stars and
comments. It runs in German and English, light and dark, at all five sizes
from [LAY-14](../../docs/design-system/reviewing.md#where-to-look). At 390
and 1440 px the check also tries double text size, delivery of one landscape
photo, feedback only, viewing only and a grid with twelve photos.

The check measures the first photo before any click can scroll it into view,
then opens it. Inspect the sun and the white frame in the screenshots for
[PHOTO-12](../../docs/design-system/screens.md#shared-gallery-for-visitors).
The report and screenshots go to `ux-audit-output/visitor/` by default.
A failure sets a nonzero exit code. For a single case, use a name from
`report.txt`, for example `VISITOR_CASE=grid-390-de-light node tools/ux-audit/visitor.js`.
