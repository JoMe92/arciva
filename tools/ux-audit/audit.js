// Walks through Arciva at several viewports, takes screenshots and reports
// controls that are too small, off-screen or covered. See README.md.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const BASE = process.env.ARCIVA_URL || 'http://127.0.0.1:8000'
const { ARCIVA_EMAIL, ARCIVA_PASSWORD, ARCIVA_PROJECT_ID } = process.env
const OUT = path.resolve(process.argv[2] || 'ux-audit-output')
const ONLY = process.argv[3] ? process.argv[3].split(',') : null
// A Raspberry Pi needs many seconds for the first page. A step that waits longer has failed.
const WAIT_MS = Number(process.env.ARCIVA_WAIT_MS) || 20000
if (!ARCIVA_EMAIL || !ARCIVA_PASSWORD || !ARCIVA_PROJECT_ID) {
  console.error('Set ARCIVA_EMAIL, ARCIVA_PASSWORD and ARCIVA_PROJECT_ID.')
  process.exit(2)
}

const touch = { isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
const DEVICES = {
  mobile: { viewport: { width: 390, height: 844 }, ...touch },
  small: { viewport: { width: 360, height: 640 }, ...touch },
  landscape: { viewport: { width: 844, height: 390 }, ...touch },
  tablet: { viewport: { width: 820, height: 1180 }, ...touch },
  laptop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
}

function measure(minTarget) {
  const W = innerWidth
  const H = innerHeight
  const label = (e) =>
    (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.tagName)
      .trim()
      .slice(0, 28)
      .replace(/\n/g, ' ')
  const controls = [...document.querySelectorAll('button,a[href],input,select,textarea')]
    .filter((e) => !e.closest('[aria-hidden=true]') && getComputedStyle(e).visibility !== 'hidden')
    .map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.width && r.height)
  const scrollable = (e) => {
    for (let n = e.parentElement; n; n = n.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth) return true
    }
    return false
  }
  return {
    overflowX: document.documentElement.scrollWidth - W,
    small: controls
      .filter(({ e, r }) => {
        if (r.top >= H || r.bottom <= 0) return false
        // A label enlarges the target of the field inside it.
        const box = e.closest('label')?.getBoundingClientRect() ?? r
        return box.width < minTarget || box.height < minTarget
      })
      .map(({ e, r }) => `${label(e)} ${r.width | 0}x${r.height | 0}`),
    offscreen: controls
      .filter(({ e, r }) => (r.right > W + 1 || r.left < -1) && !scrollable(e))
      .map(({ e }) => label(e)),
  }
}

async function walk(browser, name, options) {
  const dir = path.join(OUT, name)
  fs.mkdirSync(dir, { recursive: true })
  const context = await browser.newContext(options)
  const page = await context.newPage()
  page.setDefaultTimeout(WAIT_MS)
  const report = []
  page.on('pageerror', (e) => report.push(`PAGEERROR ${e.message.slice(0, 200)}`))
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('/auth/')) report.push(`HTTP ${r.status()} ${r.url()}`)
  })
  const compact = Boolean(options.isMobile)
  let step = 0
  const shot = async (title) => {
    await page.waitForTimeout(450)
    await page.screenshot({ path: path.join(dir, `${String(step++).padStart(2, '0')}-${title}.png`) })
    const m = await page.evaluate(measure, compact ? 40 : 24)
    const list = (key) => `${key}(${m[key].length})=${[...new Set(m[key])].slice(0, 12).join('|')}`
    report.push(`${title}: overflowX=${m.overflowX} ${list('small')} ${list('offscreen')}`)
  }
  const go = async (title, action) => {
    try {
      await action()
      await shot(title)
    } catch (e) {
      report.push(`FAIL ${title}: ${e.message.split('\n')[0]}`)
    }
  }
  const button = (n, scope = page) => scope.getByRole('button', { name: n })
  const tap = (locator) => (compact ? locator.tap() : locator.click())
  const escape = () => page.keyboard.press('Escape')

  await go('login', async () => {
    await page.goto(BASE)
    await page.waitForSelector('input[type=email]')
  })
  await page.fill('input[type=email]', ARCIVA_EMAIL)
  await page.fill('input[type=password]', ARCIVA_PASSWORD)
  await page.keyboard.press('Enter')
  await go('projects', () => page.waitForTimeout(2000))
  await go('projects-filters', () => tap(button(/filter/i).first()))
  await page.goto(BASE)
  await go('projects-new', async () => {
    // On a phone, it is in the menu of the "+".
    const add = button(/^add$/i).first()
    const create = button(/new project|create/i).first()
    await add.or(create).first().waitFor()
    if (await create.isVisible()) return tap(create)
    await tap(add)
    await tap(page.getByRole('menuitem', { name: /new project/i }))
  })
  await escape()
  await go('library', async () => {
    await page.goto(`${BASE}/library`)
    await page.waitForTimeout(1200)
  })

  await go('grid', async () => {
    await page.goto(`${BASE}/projects/${ARCIVA_PROJECT_ID}`)
    await page.waitForTimeout(1800)
    if (!compact) await page.getByTestId('topbar-view-grid').click()
  })
  await go('filters', () => tap(button(/^filters/i)))
  await escape()
  await go('menu', () => tap(button('More actions')))
  await escape()

  if (compact) {
    const nav = page.getByRole('navigation', { name: 'Workspace' })
    await go('select', async () => {
      await tap(button('Select'))
      await tap(button(/^Select /).nth(1))
      await tap(button(/^Select /).nth(2))
    })
    // While photos are selected, the bar of actions stands in place of the navigation.
    await go('export', () => tap(page.getByRole('button', { name: 'Export', exact: true }).last()))
    await escape()
    await tap(button(/close/i).first()).catch(() => {})
    await tap(button('Done')).catch(() => {})
    await go('photo', async () => {
      await tap(button(/^Open /).nth(2))
      await page.waitForTimeout(600)
    })
    await go('edit', () => tap(button('Edit', nav)))
    for (const group of ['Exposure', 'Color']) {
      await go(`edit-${group.toLowerCase()}`, () => tap(button(new RegExp(group, 'i')).first()))
    }
    await go('info', () => tap(button('Info', nav)))
    await go('project', () => tap(button('Project', nav)))
    await page.goto(`${BASE}/projects/${ARCIVA_PROJECT_ID}`)
    await page.waitForTimeout(1200)
    // The back gesture must return to the grid instead of leaving the project.
    await go('back-to-grid', async () => {
      // From a panel "Photos" leads to the open photo first, then to the grid.
      for (let i = 0; i < 2 && !(await button(/^Open /).count()); i++) {
        await tap(button('Photos', nav))
        await page.waitForTimeout(300)
      }
      await tap(button(/^Open /).first())
      await page.waitForTimeout(300)
      await page.goBack()
      await page.waitForTimeout(300)
      if (!(await button(/^Open /).count())) throw new Error('back left the grid')
    })
    // On a phone, importing starts above the grid.
    await go('import', () => tap(page.getByRole('button', { name: 'Import', exact: true })))
    await escape()
    await tap(button(/close/i).first()).catch(() => {})
    await go('social-image', async () => {
      await tap(button(/^Open /).first())
      await tap(button('More actions'))
      await tap(page.getByRole('tab', { name: 'Share', exact: true }))
      await tap(page.getByRole('menuitem', { name: /social media image/i }))
    })
  } else {
    await go('detail', () => page.getByTestId('topbar-view-detail').click())
    await go('edit', () => page.getByRole('tab', { name: 'Edit' }).click())
    await go('export', () => page.getByTestId('topbar-export').click())
    await tap(button(/close/i).first()).catch(() => {})
    await go('import', async () => {
      // Narrow desktops start with the project panel collapsed.
      const expand = button(/expand .*panel/i).first()
      const start = button(/^import photos/i).first()
      if (!(await start.isVisible()) && (await expand.count())) await expand.click()
      await start.click()
    })
  }
  fs.writeFileSync(path.join(dir, 'report.txt'), report.join('\n') + '\n')
  await context.close()
}

;(async () => {
  const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--disable-gpu'] })
  const entries = Object.entries(DEVICES).filter(([name]) => !ONLY || ONLY.includes(name))
  // One after the other: several browsers at once make a small machine miss its waits.
  for (const [name, options] of entries) await walk(browser, name, options)
  await browser.close()
})()
