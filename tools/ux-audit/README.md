# UX audit

Playwright walks through Arciva and writes screenshots and a `report.txt` for
each viewport. It checks for horizontal overflow, controls outside the viewport
and small targets. See [reviewing the interface](../../docs/design-system/reviewing.md)
for the parts that need a person.

Run it against a test instance with a test account. The library needs visible
thumbnails and the project needs at least three photos, including an editable
color photo in third place. The walk opens dialogs without creating a project,
editing a photo, importing or exporting. Use a fresh output directory. Reports
and pictures can contain private information. Never commit them.

```bash
npm install --no-save playwright && npx playwright install chromium
node --test --test-concurrency=1 tools/ux-audit/audit.test.js
ARCIVA_URL=http://127.0.0.1:8000 \
ARCIVA_EMAIL=demo@example.com ARCIVA_PASSWORD=... ARCIVA_PROJECT_ID=... \
  node tools/ux-audit/audit.js ux-audit-output mobile,narrow
```

Omit `mobile,narrow` to run all seven viewports in sequence. The audit sets
the browser language to English. Repeat critical steps in German, in both
themes and with large text as described in the review guide.

## Inventory

With frontend dependencies installed, run from the repository root.

```bash
node --test tools/ux-audit/inventory.test.js
node tools/ux-audit/inventory.js > /tmp/arciva-interactions.jsonl
```

Read one JSON object per source location, with file, line, kind, name and event props.
Use `route` for entry points, `surface` for candidate dialogs, menus and overlays,
`control` for controls and component callbacks, `listener` for DOM input listeners
and `keys` for shortcut and Back hooks. Recreate it for each revision. A shared
dialog may appear at both its definition and its callers. The scan omits tests
and the design gallery. Dynamic roles, spread props, imperative controls,
platform code and OS dialogs need a separate trace. The inventory measures
source coverage only. The [application review](../../docs/design-system/review-2026-12-30.md)
gives the task, observed result and remaining checks.

## What it walks through

| Viewports | Steps |
| --- | --- |
| All | Login, projects, project filters, New project, library, library filters, project grid, photo filters and More actions |
| `small` (360×640), `mobile` (390×844), `landscape` (844×390), `tablet` (820×1180) | Select two photos, export the selection, open a photo, Edit → Light → Exposure and Color → Color, Info, Project, back to the grid, import and Social media image |
| `narrow` (1024×768), `laptop` (1280×720), `desktop` (1440×900) | Detail, the Edit tab, export and import |

The landscape walk also resizes the open social image sheet to 743 × 280 CSS pixels. This is the space left by browser and system bars on the test phone. The preview, five ratios, colour controls and primary action must still be visible before scrolling. The extra capture is `social-browser.png`.

The walk waits for each view to be ready. For example, a thumbnail must be
visible in the library and project grid. In Edit the chosen tab, pressed tool
and its controls must agree. Each wait has a limit of 60 seconds. Set
`ARCIVA_WAIT_MS` to change it on a busy machine.

## Development gallery

Start `pnpm --filter ./frontend dev`, then run `node tools/ux-audit/design-system.js`
from the repository root with Playwright available. Use `ARCIVA_URL` to select
another development server. This check needs no account or API. At 360 px in light mode
and 390 px in dark mode with normal and doubled text, it tries the
[six recovery examples](../../docs/design-system/recovery.md#try-both-sides-of-the-action),
checks the count and keyboard focus after removing a filter and operates the
tabs and the thumbnail size independently.

## Reading the report

- A positive `overflowX` means the page scrolls sideways. `offscreen` lists
  controls cut off at the horizontal edges outside scrollable strips.
- `splitWords` lists words broken across lines in a phone navigation link.
  Check the label in the screenshot. Wrapping between words is fine.
- `small` lists controls under 44 CSS pixels wide or high on touch screens
  (SPACE-2), or under 24 pixels with a mouse. Check whether a larger label
  or a surrounding touch area makes the full target big enough.
- In **Social media image** the preview, all five formats, the background
  colors and the primary action must be visible together before scrolling.
  The check tests the upper and lower edges to catch controls hidden
  behind the footer even when the page fits horizontally.
- `FAIL` names the step that failed. The walk stops for that viewport and
  continues with the next one. It exits with code 1 if any step failed and
  code 2 for invalid arguments or missing credentials. A completed walk can
  still have layout findings.
- Check `PAGEERROR` and `HTTP` lines for page and request errors. A 401 for
  the list of projects before login is expected.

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
