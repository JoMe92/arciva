// Walks through Arciva at several viewports and measures each view. See README.md.
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const touch = { isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
const DEVICES = {
  mobile: { viewport: { width: 390, height: 844 }, ...touch },
  small: { viewport: { width: 360, height: 640 }, ...touch },
  landscape: { viewport: { width: 844, height: 390 }, ...touch },
  tablet: { viewport: { width: 820, height: 1180 }, ...touch },
  narrow: { viewport: { width: 1024, height: 768 }, deviceScaleFactor: 1 },
  laptop: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
}

function measure(hasTouch) {
  const minTarget = hasTouch ? 44 : 24
  const W = innerWidth
  const H = innerHeight
  const label = (e) =>
    (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.tagName)
      .trim()
      .slice(0, 28)
      .replace(/\n/g, ' ')
  const targets =
    'button,a[href],input,select,textarea,[role="button"],[role="tab"],[role="switch"],[role="radio"]'
  const controls = [...document.querySelectorAll(targets)]
    .filter(
      (e) => !e.closest('[inert],[aria-hidden=true]') && getComputedStyle(e).visibility !== 'hidden'
    )
    .map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.width && r.height)
  if (!controls.length) throw new Error('No visible controls')
  const scrollable = (e) => {
    for (let n = e.parentElement; n; n = n.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth)
        return true
    }
    return false
  }
  return {
    overflowX: document.documentElement.scrollWidth - W,
    // A word can break inside its own link without making the page any wider.
    splitWords: controls
      .filter(({ e }) => e.matches('.nav-link.bar-word'))
      .flatMap(({ e }) => {
        const name = e.querySelector('span')
        if (!name || name.childNodes.length !== 1 || name.firstChild.nodeType !== Node.TEXT_NODE)
          return []
        const range = document.createRange()
        const text = name.firstChild
        const split = []
        for (const match of text.data.matchAll(/\S+/g)) {
          range.setStart(text, match.index)
          range.setEnd(text, match.index + match[0].length)
          const lines = new Set(Array.from(range.getClientRects(), (rect) => rect.top))
          if (lines.size > 1) split.push(match[0])
        }
        return split
      }),
    small: controls
      .filter(({ e, r }) => {
        if (r.top >= H || r.bottom <= 0 || r.left >= W || r.right <= 0) return false
        if (r.width >= minTarget && r.height >= minTarget) return false
        // A label can also give a small field a full target.
        return !Array.from(e.labels ?? []).some((label) => {
          const box = label.getBoundingClientRect()
          return box.width >= minTarget && box.height >= minTarget
        })
      })
      .map(({ e, r }) => `${label(e)} ${r.width | 0}x${r.height | 0}`),
    offscreen: controls
      .filter(({ e, r }) => (r.right > W + 1 || r.left < -1) && !scrollable(e))
      .map(({ e }) => label(e)),
  }
}

// GridPicture marks a decoded thumbnail with data-there. A tile with a place
// for an image (or a tile rendered ahead of the scroll position) is not enough.
function photoVisible(view) {
  const selector =
    view === 'grid'
      ? 'main [data-grid-index] :is(img[data-there], canvas)'
      : 'main :is(img[alt]:not([alt=""]), canvas[role="img"]):not(button *)'
  return [...document.querySelectorAll(selector)].some((image) => {
    if (image instanceof HTMLImageElement && (!image.complete || !image.naturalWidth)) return false
    const box = image.getBoundingClientRect()
    return (
      box.width > 0 &&
      box.height > 0 &&
      box.right > 0 &&
      box.bottom > 0 &&
      box.left < innerWidth &&
      box.top < innerHeight &&
      image.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    )
  })
}

const button = (scope, name, state) => scope.getByRole('button', { name, exact: true, ...state })
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true })

// The preview can fit the page while the bottom of a choice is behind the dialog footer.
// Do not use scrollIntoView or a Playwright action here. Both would hide the problem.
function checkSocialImage(panel) {
  const format = panel.querySelectorAll('input[name="format"]')
  const color = panel.querySelector('input[type="color"]')
  const swatches = color?.closest('fieldset')?.querySelectorAll('button')
  if (format.length !== 5 || swatches?.length !== 4)
    throw new Error('Expected five formats and four background colors')
  const targets = [
    panel.querySelector('[role="img"]'),
    ...Array.from(format, (choice) => choice.labels[0]),
    ...swatches,
    color,
    panel.querySelector('.btn--primary'),
  ]
  for (const target of targets) {
    if (!target) throw new Error('Missing preview or export control')
    const { left, right, top, bottom } = target.getBoundingClientRect()
    const hit = (y) => target.contains(document.elementFromPoint((left + right) / 2, y))
    if (left < 0 || right > innerWidth || !hit(top + 2) || !hit(bottom - 2)) {
      const label = target.getAttribute('aria-label') || target.innerText.trim()
      throw new Error('Hidden or clipped before scrolling: ' + label.replace(/\s+/g, ' '))
    }
  }
}

async function openFilters(scope, press) {
  // The number of active filters can be a badge, in parentheses or spoken.
  const name = /^Filters\b/
  await press(button(scope, name, { expanded: false }))
  await button(scope, name, { expanded: true, includeHidden: true }).waitFor()
}

async function chooseTool(page, part, tool) {
  const parts = page.getByRole('tablist', { name: 'Parts of the edits' })
  const tools = page.getByRole('group', { name: 'Tools', exact: true })
  // Both the tab and the tool can carry the "changed" mark.
  const named = (label) => new RegExp('^' + label + '( changed)?$')
  await parts.getByRole('tab', { name: named(part) }).tap()
  await parts.getByRole('tab', { name: named(part), selected: true }).waitFor()
  await button(tools, named(tool)).tap()
  await button(tools, named(tool), { pressed: true }).waitFor()
  await page.getByRole('region', { name: tool, exact: true }).waitFor()
}

async function visit(page, compact, step) {
  const { ARCIVA_EMAIL, ARCIVA_PASSWORD, ARCIVA_PROJECT_ID } = process.env
  const base = (process.env.ARCIVA_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  const go = (url) => page.goto(base + url, { waitUntil: 'domcontentloaded' })
  const press = (control) => (compact ? control.tap() : control.click())
  const main = page.getByRole('main')
  const header = page.getByRole('banner')
  const tiles = page.locator('[data-grid-index]')
  const photos = button(main, /^Open /).and(tiles)
  const waitForGrid = async () => {
    await photos.first().waitFor()
    await page.waitForFunction(photoVisible, 'grid')
  }
  const close = async (panel) => {
    await press(button(panel, /^Close /))
    await panel.waitFor({ state: 'hidden' })
  }
  const filters = dialog(page, 'Filters')
  const menu = page.getByRole('menu', { name: 'More actions', exact: true })
  const openMenu = async () => {
    await press(button(header, 'More actions'))
    await menu.waitFor()
  }
  const parts = page.getByRole('tablist', { name: 'Parts of the edits' })
  const view = page.getByRole('group', { name: 'View', exact: true })

  await step('login', async () => {
    await go('')
    await button(page, 'Log in').waitFor()
  })
  await step('projects', async () => {
    await page.getByLabel('Email', { exact: true }).fill(ARCIVA_EMAIL)
    await page.getByLabel('Password', { exact: true }).fill(ARCIVA_PASSWORD)
    await press(button(page, 'Log in'))
    await button(main.getByRole('article'), /^Open /)
      .first()
      .waitFor()
  })
  await step('projects-filters', async () => {
    await openFilters(main.getByRole('search'), press)
    await filters.getByRole('combobox', { name: 'Client' }).waitFor()
  })
  await step('projects-new', async () => {
    await close(filters)
    const add = button(header, /^(Add|New project or import photos)$/)
    const create = button(header, 'New project')
    await add.or(create).waitFor()
    if (await add.isVisible()) {
      await press(add)
      await press(page.getByRole('menuitem', { name: 'New project', exact: true }))
    } else {
      await press(create)
    }
    await dialog(page, 'New project').waitFor()
  })
  await step('library', async () => {
    await close(dialog(page, 'New project'))
    await go('/library')
    await main.getByRole('region', { name: 'Photos', exact: true }).waitFor()
    await page.waitForFunction(photoVisible, 'grid')
  })
  await step('library-filters', async () => {
    await openFilters(main, press)
    await button(filters, 'JPEG').waitFor()
  })
  await step('grid', async () => {
    await go('/projects/' + ARCIVA_PROJECT_ID)
    if (!compact) await button(view, 'Grid', { pressed: true }).waitFor()
    await waitForGrid()
  })
  await step('filters', async () => {
    await openFilters(compact ? main : header, press)
    await filters.getByRole('group', { name: 'Type', exact: true }).waitFor()
  })
  await step('menu', async () => {
    await close(filters)
    await openMenu()
  })
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })

  if (compact) {
    const nav = page.getByRole('navigation', { name: 'Workspace' })
    const panel = async (name) => {
      const control = button(nav, name)
      await control.tap()
      await control.and(page.locator('[aria-current="page"]')).waitFor()
    }
    const selection = page.getByRole('group', { name: 'Selected photos' })
    const waitForPhoto = async () => {
      await button(header, 'Back to all photos').waitFor()
      await page.waitForFunction(photoVisible, 'detail')
    }
    await step('select', async () => {
      await button(main, 'Select', { pressed: false }).tap()
      await button(main, 'Done', { pressed: true }).waitFor()
      const available = button(main, /^Select /, { pressed: false }).and(tiles)
      const selected = button(main, /^Select /, { pressed: true }).and(tiles)
      for (let i = 0; i < 2; i++) {
        await available.first().tap()
        await selected.nth(i).waitFor()
      }
      await main.getByText('2 selected', { exact: true }).waitFor()
    })
    await step('export', async () => {
      await button(selection, 'Export').tap()
      await dialog(page, 'Export 2 photos').waitFor()
    })
    await step('photo', async () => {
      await close(dialog(page, 'Export 2 photos'))
      await button(main, 'Done').tap()
      await photos.nth(2).tap()
      await waitForPhoto()
    })
    await step('edit', async () => {
      await panel('Edit')
      await parts.getByRole('tab', { selected: true }).waitFor()
    })
    await step('edit-exposure', () => chooseTool(page, 'Light', 'Exposure'))
    await step('edit-color', () => chooseTool(page, 'Color', 'Color'))
    await step('info', async () => {
      await panel('Info')
      await button(main, 'Key data').waitFor()
    })
    await step('project', async () => {
      await panel('Project')
      await button(main, 'Date').waitFor()
    })
    await step('back-to-grid', async () => {
      // The panel is above the photo. Back from that photo must restore the grid.
      await panel('Photos')
      await waitForPhoto()
      await page.goBack()
      await waitForGrid()
    })
    await step('import', async () => {
      await button(header, 'Import photos into this project').tap()
      await dialog(page, /^Import photos into /).waitFor()
    })
    await step('social-image', async () => {
      await close(dialog(page, /^Import photos into /))
      await photos.first().tap()
      await waitForPhoto()
      await button(header, 'More actions').tap()
      await page.getByRole('tab', { name: 'Share', exact: true }).tap()
      const share = page.getByRole('menu', { name: 'Share', exact: true })
      await share.getByRole('menuitem', { name: /^Social media image/ }).tap()
      await dialog(page, 'Social media image').getByRole('img').waitFor()
    })
  } else {
    await step('detail', async () => {
      await button(view, 'Detail').click()
      await button(view, 'Detail', { pressed: true }).waitFor()
      await page.waitForFunction(photoVisible, 'detail')
    })
    await step('edit', async () => {
      const panel = page.getByRole('complementary', { name: 'Photo panel' })
      await panel.waitFor()
      const expand = button(panel, 'Expand photo panel')
      if (await expand.isVisible()) await expand.click()
      const tabs = panel.getByRole('tablist', { name: 'Photo panel' })
      await tabs.getByRole('tab', { name: 'Edit' }).click()
      await tabs.getByRole('tab', { name: 'Edit', selected: true }).waitFor()
      await parts.getByRole('tab', { selected: true }).waitFor()
    })
    await step('export', async () => {
      await button(header, /^Export\s*\d*$/).click()
      await dialog(page, 'Export 1 photo').waitFor()
    })
    await step('import', async () => {
      await close(dialog(page, 'Export 1 photo'))
      await button(header, 'Import photos into this project').click()
      await dialog(page, /^Import photos into /).waitFor()
    })
  }
}

async function walk(browser, dir, options) {
  fs.mkdirSync(dir, { recursive: true })
  const context = await browser.newContext({ ...options, locale: 'en-GB' })
  const report = []
  let current = 'start'
  let number = 0
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(Number(process.env.ARCIVA_WAIT_MS) || 60000)
    page.on('pageerror', (e) => report.push(`PAGEERROR ${e.message.slice(0, 200)}`))
    page.on('response', (r) => {
      const url = new URL(r.url())
      if (r.status() >= 400 && !url.pathname.includes('/auth/')) {
        report.push(`HTTP ${r.status()} ${url.pathname}`)
      }
    })
    await visit(page, options.isMobile, async (title, action) => {
      current = title
      await action()
      const name = `${String(number++).padStart(2, '0')}-${title}.png`
      await page.screenshot({ path: path.join(dir, name), animations: 'disabled' })
      if (title === 'social-image') {
        const panel = dialog(page, 'Social media image')
        await panel.evaluate(checkSocialImage)
        // The browser and Android navigation take part of the landscape viewport.
        if (options === DEVICES.landscape) {
          await page.setViewportSize({ width: 743, height: 280 })
          await page.screenshot({ path: path.join(dir, 'social-browser.png'), animations: 'disabled' })
          await panel.evaluate(checkSocialImage)
          await page.setViewportSize(options.viewport)
        }
      }
      const m = await page.evaluate(measure, Boolean(options.hasTouch))
      const list = (key) =>
        `${key}(${m[key].length})=${[...new Set(m[key])].slice(0, 12).join('|')}`
      report.push(
        `${title}: overflowX=${m.overflowX} ${list('small')} ${list('offscreen')} ${list('splitWords')}`
      )
    })
    return true
  } catch (e) {
    // All following steps depend on the view that failed to appear.
    const failure = `FAIL ${current}: ${e.message.split('\n')[0]}`
    report.push(failure)
    console.error(`${path.basename(dir)}: ${failure}`)
    return false
  } finally {
    fs.writeFileSync(path.join(dir, 'report.txt'), report.join('\n') + '\n')
    await context.close()
  }
}

async function main() {
  const { ARCIVA_EMAIL, ARCIVA_PASSWORD, ARCIVA_PROJECT_ID } = process.env
  if (!ARCIVA_EMAIL || !ARCIVA_PASSWORD || !ARCIVA_PROJECT_ID) {
    console.error('Set ARCIVA_EMAIL, ARCIVA_PASSWORD and ARCIVA_PROJECT_ID.')
    return 2
  }
  const out = path.resolve(process.argv[2] || 'ux-audit-output')
  const names = process.argv[3] ? process.argv[3].split(',') : Object.keys(DEVICES)
  if (names.some((name) => !Object.hasOwn(DEVICES, name))) {
    console.error('Choose viewports from ' + Object.keys(DEVICES).join(', '))
    return 2
  }
  const browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--disable-gpu'] })
  try {
    let code = 0
    // Several browsers at once make a small machine miss its waits.
    for (const name of new Set(names)) {
      if (!(await walk(browser, path.join(out, name), DEVICES[name]))) code = 1
    }
    return code
  } finally {
    await browser.close()
  }
}

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code
  })
}

module.exports = { DEVICES, measure, photoVisible, checkSocialImage, openFilters, chooseTool, walk }
