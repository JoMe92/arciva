// The development gallery has no API or login. Run this with the Vite server up.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const url = new URL('/design-system.html', process.env.ARCIVA_URL || 'http://127.0.0.1:5173')

async function check(browser, width, fontSize) {
  const size = `${width}px, ${fontSize}px text`
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    hasTouch: true,
    colorScheme: width === 360 ? 'light' : 'dark',
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Page.setFontSizes', {
    fontSizes: { standard: fontSize, fixed: fontSize },
  })
  await page.goto(url.href)
  await page.getByRole('heading', { name: 'Design system' }).waitFor()
  await page.evaluate(() => document.fonts.ready)

  const root = page.locator('html')
  assert.equal(await root.evaluate((el) => getComputedStyle(el).fontSize), `${fontSize}px`, size)
  assert.equal(await root.evaluate((el) => el.scrollWidth - el.clientWidth), 0, size)

  // A page can fit while the labels still overlap or the tabs are too small to tap.
  const tabs = page.getByRole('tablist', { name: 'Parts' }).getByRole('tab')
  const labels = page.getByRole('radiogroup', { name: 'Thumbnails' }).locator('label')
  for (const controls of [tabs, labels]) {
    assert.equal(await controls.count(), 3, size)
    const broken = await controls.evaluateAll((items) =>
      items
        .filter(
          (el) => el.clientHeight < 44 || el.clientWidth < 44 || el.scrollWidth > el.clientWidth
        )
        .map((el) => el.textContent)
    )
    assert.deepEqual(broken, [], size)
  }
  // A working example must still have a reachable way back when its action disappears.
  const example = page.locator('#recovery')
  const situation = example.getByRole('combobox', { name: 'Situation' })
  const button = (name) => example.getByRole('button', { name, exact: true })
  for (const [value, action] of [
    ['filtered', 'Clear filters'],
    ['incomplete', 'Finish loading'],
    ['failed', 'Try again'],
    ['offline', 'Restore connection'],
    ['empty', 'Add sample photos'],
    ['hidden', 'Show hidden'],
  ]) {
    await situation.selectOption(value)
    const control = button(action)
    const fits = await control.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return rect.left >= 0 && rect.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1
    })
    assert.ok(fits, `${size}: ${action}`)
    await control.tap()
    if (value === 'hidden') {
      assert.equal(await control.getAttribute('aria-pressed'), 'true', size)
      await control.tap()
      assert.equal(await control.getAttribute('aria-pressed'), 'false', size)
      continue
    }
    if (value === 'incomplete') await button('Clear filters').tap()
    if (value === 'failed') {
      assert.ok(await button('Trying again…').isDisabled(), size)
      await button('Simulate reply').tap()
    }
    assert.equal(await example.getByRole('listitem').count(), 2, size)
    await button('Restart example').tap()
    assert.ok(await situation.evaluate((el) => el === document.activeElement), size)
  }
  // At double text size a cut-off count and a faded first chip can look like one label.
  const tags = page.getByRole('group', { name: 'Tags' })
  const filters = page.getByRole('group', { name: 'Active filters' })
  await tags.getByRole('button', { name: 'Travel' }).tap()
  const count = filters.getByText('4 of 23 photos')
  assert.ok(await count.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), size)
  await filters.getByRole('button', { name: 'Remove filter: Family' }).tap()
  const next = filters.getByRole('button', { name: 'Remove filter: Travel' })
  assert.ok(await next.evaluate((el) => el === document.activeElement), size)
  assert.ok(
    await next.evaluate((el) => {
      const strip = el.parentElement.getBoundingClientRect()
      const item = el.getBoundingClientRect()
      return item.left >= strip.left - 1 && item.right <= strip.right + 1
    }),
    size
  )
  await filters.getByRole('button', { name: 'Clear all' }).tap()
  assert.ok(
    await tags
      .getByRole('button', { name: 'Family' })
      .evaluate((el) => el === document.activeElement),
    size
  )
  const crop = page.getByRole('tab', { name: 'Crop' })
  await crop.tap()
  assert.equal(await crop.getAttribute('aria-selected'), 'true', size)
  await labels.filter({ hasText: 'Large' }).tap()
  assert.ok(await page.getByRole('radio', { name: 'Large' }).isChecked(), size)
  await page.close()
}

async function run() {
  const browser = await chromium.launch()
  try {
    for (const width of [360, 390]) {
      await check(browser, width, 16)
      await check(browser, width, 32)
    }
  } finally {
    await browser.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
