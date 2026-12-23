import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { build, resolveLink, slug, themeColors } from './build.mjs'
import { PAGES } from './pages.mjs'

const BASE = '/arciva/'
let out

before(() => {
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'arciva-website-'))
  build(out, BASE)
})
after(() => fs.rmSync(out, { recursive: true, force: true }))

const pages = () => fs.globSync('**/*.html', { cwd: out })
const read = (file) => fs.readFileSync(path.join(out, file), 'utf8')

test('every page exists', () => {
  assert.equal(pages().length, PAGES.length + 2)
})

test('links and pictures lead somewhere', () => {
  for (const page of pages()) {
    for (const [, url] of read(page).matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?|mailto):/.test(url)) continue
      const [file, anchor] = url.split('#')
      if (file) assert.ok(file.startsWith(BASE), `${page}: ${url} leaves the website`)
      let target = file ? file.slice(BASE.length) : page
      if (target === '' || target.endsWith('/')) target += 'index.html'
      assert.ok(fs.existsSync(path.join(out, target)), `${page}: ${url} does not exist`)
      if (anchor) assert.ok(read(target).includes(`id="${anchor}"`), `${page}: ${url} has no such section`)
    }
  }
})

test('pictures have a description and a size', () => {
  for (const page of pages()) {
    for (const [image] of read(page).matchAll(/<img src[^>]*>/g)) {
      assert.match(image, /alt="[^"]+"/, page)
      assert.match(image, /width="\d+" height="\d+"/, page)
    }
  }
})

test('files without a page are linked on GitHub', () => {
  assert.match(resolveLink('learning/jaeger.md', 'self-hosting.md', BASE), /^https:\/\/github\.com\/.*\/docs\/learning\/jaeger\.md$/)
  assert.equal(resolveLink('editing.md#tools', 'user-guide/README.md', BASE), '/arciva/guide/editing/#tools')
  assert.throws(() => resolveLink('missing.md', 'installation.md', BASE), /does not exist/)
})

test('sections have the same address as on GitHub', () => {
  assert.equal(slug('3. Choose where the data goes'), '3-choose-where-the-data-goes')
})

test('colors come from the application', () => {
  assert.match(themeColors(), /--primary: #/)
  assert.match(themeColors(), /data-theme='dark'/)
})

test('the search knows every page', () => {
  const urls = JSON.parse(read('search.json')).map((entry) => entry.url.split('#')[0])
  for (const page of PAGES) assert.ok(urls.includes(page.path), page.path)
})
