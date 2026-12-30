const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { after, before, test } = require('node:test')
const { chromium } = require('playwright')
const { DEVICES, checkSocialImage, chooseTool, measure, openFilters, photoVisible, walk } = require('./audit')

let browser
let page
before(async () => {
  browser = await chromium.launch({ args: ['--disable-dev-shm-usage', '--disable-gpu'] })
  page = await browser.newPage(DEVICES.mobile)
})
after(async () => browser?.close())

test('the default walk includes the first desktop width', () => {
  assert.deepEqual(DEVICES.narrow.viewport, { width: 1024, height: 768 })
  assert.ok(!DEVICES.narrow.isMobile)
})

test('touch targets need 44 px on both axes, including the label of a field', async () => {
  await page.setContent(`
    <style>button, label { display: block; width: 44px; height: 44px; padding: 0; border: 0 }</style>
    <button style="width: 40px">Narrow</button>
    <button style="height: 43px">Short</button>
    <button>Fits</button>
    <label><input type="radio"></label>
  `)
  assert.deepEqual((await page.evaluate(measure, true)).small, ['Narrow 40x44', 'Short 44x43'])
  assert.deepEqual((await page.evaluate(measure, false)).small, [])
})

test('navigation may wrap between words while a split label needs review', async () => {
  await page.setContent(`
    <style>.nav-link span { display:block; font:16px monospace; width:10ch; overflow-wrap:anywhere }</style>
    <a class="nav-link bar-word" href="/profiles"><span>Farbprofile</span></a>
    <a class="nav-link bar-word" href="/colors"><span>Color profiles</span></a>
  `)
  const report = await page.evaluate(measure, true)
  assert.equal(report.overflowX, 0)
  assert.deepEqual(report.splitWords, ['Farbprofile'])
  await page.addStyleTag({ content: '.nav-link span { width: 12ch }' })
  assert.deepEqual((await page.evaluate(measure, true)).splitWords, [])
})

test('a grid waits through placeholders and tiles outside the viewport', async () => {
  await page.setContent('<main></main>')
  const ready = () => page.evaluate(photoVisible, 'grid')
  assert.equal(await ready(), false)
  await assert.rejects(page.evaluate(measure, true), /No visible controls/)
  await page.setContent(`
    <main>
      <img src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'/>">
      <div data-grid-index="0"><button><img width="40" height="40" data-waits></button></div>
      <button data-grid-index="1" style="position:absolute;top:200vh"><canvas></canvas></button>
    </main>
  `)
  assert.equal(await ready(), false)
  const tile = page.locator('button img')
  await tile.evaluate(async (image) => {
    image.removeAttribute('data-waits')
    image.src = document.querySelector('main > img').src
    await image.decode()
  })
  assert.equal(await ready(), false)
  await tile.evaluate((image) => {
    image.dataset.there = 'late'
  })
  assert.equal(await ready(), true)
  assert.equal(await page.evaluate(photoVisible, 'detail'), false)
  await tile.evaluate((image) => {
    image.hidden = true
  })
  assert.equal(await ready(), false)
  await page.locator('button[data-grid-index]').evaluate((tile) => {
    tile.style.top = '50px'
  })
  assert.equal(await ready(), true)
})

test('a failed step leaves a failure report and no successful screenshot', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ux-audit-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const context = await browser.newContext()
  await context.route('**/*', (route) => route.abort())
  t.mock.method(console, 'error', () => {})
  const ok = await walk({ newContext: () => context }, dir, DEVICES.narrow)
  assert.equal(ok, false)
  assert.deepEqual(fs.readdirSync(dir), ['report.txt'])
  assert.match(fs.readFileSync(path.join(dir, 'report.txt'), 'utf8'), /^FAIL login:/)
})

test('opens the filters of the requested area and checks their expanded state', async () => {
  await page.setContent(`
    <button aria-expanded="false">Filters</button>
    <header>
      <button>Clear filters</button>
      <button aria-expanded="false" onclick="this.ariaExpanded='true'">Filters, 2 active</button>
    </header>
  `)
  await openFilters(page.getByRole('banner'), (control) => control.tap())
  assert.equal(await page.getByRole('button', { expanded: true }).innerText(), 'Filters, 2 active')
})

test('chooses Color in Parts of the edits and then in Tools, without changing the photo', async () => {
  await page.setContent(`
    <button onclick="this.textContent='wrong'">Color</button>
    <div role="tablist" aria-label="Parts of the edits">
      <button role="tab" aria-selected="false"
        onclick="this.ariaSelected='true'; document.querySelector('[role=group]').hidden=false">Color changed</button>
    </div>
    <div role="group" aria-label="Tools" hidden>
      <button aria-pressed="false"
        onclick="this.ariaPressed='true'; document.querySelector('section').hidden=false">Color</button>
    </div>
    <section aria-label="Color" hidden>Temperature</section>
  `)
  await chooseTool(page, 'Color', 'Color')
  assert.equal(await page.getByRole('region').isVisible(), true)
  assert.equal(await page.locator('body > button').innerText(), 'Color')
})

test('the social image needs every background color above the footer before scrolling', async () => {
  await page.setContent(`
    <div role="dialog">
      <div role="img">Preview</div>
      ${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="format">${n}</label>`).join('')}
      <fieldset style="border:none; padding:0; margin:0;">
        <button>White</button><button>Sand</button><button>Gray</button><button>Black</button>
        <input type="color" aria-label="Custom">
      </fieldset>
      <footer style="position:relative; background:white"><button class="btn--primary">Download</button></footer>
    </div>
  `)
  const panel = page.getByRole('dialog')
  await panel.evaluate(checkSocialImage)
  await page.locator('footer').evaluate((footer) => (footer.style.top = '-12px'))
  await assert.rejects(panel.evaluate(checkSocialImage), /Hidden or clipped before scrolling/)
})
