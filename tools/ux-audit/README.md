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
