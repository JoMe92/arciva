// The first view of a public link (PHOTO-12, LAY-14, BTN-1). No library or account.
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const base = new URL(process.env.ARCIVA_URL || 'http://127.0.0.1:5173')
assert(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use a local development server.')
const out = path.resolve(process.argv[2] || 'ux-audit-output/visitor')
const api = '/v1/shared/layout-example'
const sizes = [[360, 640], [390, 844], [844, 390], [1024, 768], [1440, 900]]

function gallery(mode) {
  const selection = mode === 'selection' || mode === 'grid'
  const feedback = selection || mode === 'feedback'
  const photos = Array.from({ length: mode === 'grid' ? 12 : 1 }, (_, index) => {
    const wide = mode === 'delivery' || index % 2 === 1
    return {
      number: index + 1, version: 1, chosen: false, stars: 0, bytes: 515072,
      width: wide ? 1500 : 1000, height: wide ? 1000 : 1500,
    }
  })
  return {
    photos, cover: 1, title: 'Alpen', sender: 'Studio Nord', text: 'Danke!',
    ends_at: '2030-01-29T12:00:00Z', downloads: mode === 'show' || mode === 'feedback' ? null : 'web',
    selection, selection_limit: selection ? 1 : null, stars: feedback, comments_allowed: feedback,
    comments: [], me: null,
  }
}

// The sun and the frame make it easy to spot missing edges in the screenshots.
function image({ width, height, number }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#375372"/><stop offset="0.6" stop-color="#f8b489"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#sky)"/>
    <circle cx="${20 + (number * 13) % 60}%" cy="20%" r="94" fill="#ffe5ae"/>
    <path d="M0 ${height * .6} L${width * .3} ${height * .4} ${width} ${height * .7} V${height} H0Z" fill="#37596b"/>
    <path d="M0 ${height * .8} L${width} ${height * .48} V${height} H0Z" fill="#16383e"/>
    <rect x="2%" y="2%" width="96%" height="96%" stroke="white" fill="none" stroke-width="4"/>
  </svg>`
}

async function measure(button, { single, theme, large }) {
  const photo = button.querySelector('img')
  await photo.decode()
  await document.fonts.ready
  const box = photo.getBoundingClientRect()
  const scale = Math.min(box.width / photo.naturalWidth, box.height / photo.naturalHeight)
  const width = photo.naturalWidth * scale
  const height = photo.naturalHeight * scale
  const centerX = box.x + box.width / 2
  const centerY = box.y + box.height / 2
  // Hit-test before Playwright has a chance to scroll the button into view.
  const reaches = (x, y) => button.contains(document.elementFromPoint(x, y))
  const errors = []
  const root = document.documentElement
  if (root.dataset.theme !== theme) errors.push('wrong theme')
  if (large && getComputedStyle(root).fontSize !== '32px') errors.push('text size unchanged')
  if (single) {
    const letterboxed = box.width - width > 1 || box.height - height > 1
    if (letterboxed && getComputedStyle(photo).objectFit !== 'contain') errors.push('cropped or distorted')
    if (Math.max(width, height) < Math.min(innerWidth, innerHeight) / 2) errors.push('only a thumbnail')
    const visible = [0, -1, 1].every((n) =>
      reaches(centerX, centerY + n * (height / 2 - 3)) &&
      reaches(centerX + n * (width / 2 - 3), centerY)
    )
    if (!visible) errors.push('photo clipped or covered')
  } else if (!reaches(centerX, box.top + 20)) errors.push('first row out of view')
  const duplicate = [...document.images].some((img) => img.src.includes('/photos/1/') && !button.contains(img))
  if (duplicate) errors.push('duplicate cover')
  const primary = [...document.querySelectorAll('.btn--primary')].filter((el) => el.getClientRects().length)
  if (primary.length > 1) errors.push('competing primary actions')
  for (let node = button; node; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1) {
      errors.push('horizontal overflow')
      break
    }
  }
  const top = centerY - height / 2
  return { errors, size: `${Math.round(width)}×${Math.round(height)} at y=${Math.round(top)}` }
}

async function visit(browser, mode, [width, height], lang, theme, large = false) {
  const name = `${mode}-${width}-${lang}-${theme}${large ? '-200' : ''}`
  if (process.env.VISITOR_CASE && !name.includes(process.env.VISITOR_CASE)) return
  const phone = width < 1024
  const page = await browser.newPage({
    viewport: { width, height }, locale: lang, colorScheme: theme, serviceWorkers: 'block',
    ...(phone ? { isMobile: true, hasTouch: true, userAgent: devices['Pixel 5'].userAgent } : {}),
  })
  page.setDefaultTimeout(Number(process.env.ARCIVA_WAIT_MS) || 30000)
  const data = gallery(mode)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    if (large) {
      const session = await page.context().newCDPSession(page)
      await session.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 32 } })
    }
    await page.route('**/*', (route) => {
      const { origin, pathname } = new URL(route.request().url())
      if (origin !== base.origin || route.request().method() !== 'GET') return route.abort()
      if (!pathname.startsWith('/v1/')) return route.continue()
      if (pathname === api) return route.fulfill({ json: data })
      const number = pathname.match(/\/photos\/(\d+)\/(thumb|preview)$/)?.[1]
      const photo = data.photos.find((item) => item.number === Number(number))
      if (!photo) return route.abort()
      return route.fulfill({ contentType: 'image/svg+xml', body: image(photo) })
    })
    await page.goto(`${base.origin}/g/layout-example`)
    const open = page.getByRole('button', {
      name: lang === 'de' ? 'Foto 1 öffnen' : 'Open photo 1', exact: true,
    })
    const result = await open.evaluate(measure, { single: data.photos.length === 1, theme, large })
    errors.push(...result.errors)
    await page.screenshot({ path: path.join(out, `${name}.png`), animations: 'disabled' })
    if (phone) await open.tap()
    else await open.click()
    await page.getByRole('dialog').waitFor()
    return [name, result.size, errors.join(', ') || 'OK']
  } catch (error) {
    return [name, '', error.message.split('\n')[0]]
  } finally {
    await page.close()
  }
}

async function run() {
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  const rows = []
  const check = async (...args) => {
    const row = await visit(browser, ...args)
    if (!row) return
    const line = row.join('  ')
    rows.push(line)
    console.log(line)
    if (row[2] !== 'OK') process.exitCode = 1
  }
  try {
    for (const lang of ['de', 'en']) {
      for (const theme of ['light', 'dark']) {
        for (const size of sizes) await check('selection', size, lang, theme)
      }
    }
    for (const size of [sizes[1], sizes[4]]) {
      for (const mode of ['show', 'delivery', 'feedback', 'grid']) await check(mode, size, 'de', 'light')
      await check('selection', size, 'de', 'light', true)
    }
  } finally {
    await browser.close()
  }
  assert(rows.length, 'No matching visitor cases.')
  fs.writeFileSync(path.join(out, 'report.txt'), rows.join('\n') + '\n')
}

run()
