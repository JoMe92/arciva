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
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: fontSize, fixed: fontSize } })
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
        .filter((el) => el.clientHeight < 44 || el.clientWidth < 44 || el.scrollWidth > el.clientWidth)
        .map((el) => el.textContent)
    )
    assert.deepEqual(broken, [], size)
  }
  await page.getByRole('tab', { name: 'Crop' }).tap()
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
