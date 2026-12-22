# UX audit

Walks through Arciva with Playwright on phone, tablet, laptop and desktop
viewports, takes a screenshot of every step and writes a `report.txt` per
viewport. The report lists horizontal overflow, controls outside the viewport,
controls that are too small to touch, page errors and failed requests.

Run it against a test instance, never against your real library:

```bash
npm install --no-save playwright && npx playwright install chromium
ARCIVA_URL=http://127.0.0.1:8000 \
ARCIVA_EMAIL=demo@example.com ARCIVA_PASSWORD=... ARCIVA_PROJECT_ID=... \
  node tools/ux-audit/audit.js ux-audit-output mobile,desktop
```

The project needs at least three photos. Screenshots contain your photos, so the
output directory is ignored by Git. Do not commit it.
