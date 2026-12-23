// Builds the website from the Markdown files in docs/ into website/dist.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Marked } from 'marked'
import { PAGES, SECTIONS } from './pages.mjs'
import { home, layout } from './theme/layout.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.dirname(HERE)
const DOCS = path.join(ROOT, 'docs')
const REPOSITORY = 'https://github.com/JoMe92/arciva'

export const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z#0-9]+;/g, '')
    .replace(/[^\p{L}\p{N}\- _]/gu, '')
    .trim()
    .replace(/ /g, '-')

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const plain = (html) =>
  html
    .replace(/<\/(p|li|td|th|tr|h\d|figcaption|pre)>/g, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()

/** Width and height of a WebP file, so that the page does not jump while pictures load. */
export function webpSize(file) {
  const data = fs.readFileSync(file)
  const kind = data.toString('latin1', 12, 16)
  if (kind === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1]
  if (kind === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff]
  const bits = data.readUInt32LE(21)
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
}

/** Turns a link of a Markdown file into one of the website, or of GitHub if there is no page. */
export function resolveLink(href, source, base) {
  if (/^(https?:|mailto:|#)/.test(href)) return href
  const [file, anchor] = href.split('#')
  const target = path.posix.normalize(path.posix.join('docs', path.posix.dirname(source), file))
  if (!fs.existsSync(path.join(ROOT, target))) throw new Error(`${source}: ${href} does not exist`)
  const page = PAGES.find((entry) => `docs/${entry.source}` === target)
  const hash = anchor ? `#${anchor}` : ''
  if (page) return `${base}${page.path}${hash}`
  const kind = fs.statSync(path.join(ROOT, target)).isDirectory() ? 'tree' : 'blob'
  return `${REPOSITORY}/${kind}/main/${target}${hash}`
}

/** One Markdown file as HTML, with its headings and the texts for the search. */
export function render(source, base) {
  const headings = []
  const used = new Map()
  const images = new Set()
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens)
        let id = slug(html)
        const count = used.get(id) ?? 0
        used.set(id, count + 1)
        if (count) id = `${id}-${count}`
        headings.push({ id, depth, text: plain(html) })
        if (depth === 1) return `<h1>${html}</h1>\n`
        return `<h${depth} id="${id}">${html}<a class="anchor" href="#${id}" aria-label="Link to this section">#</a></h${depth}>\n`
      },
      link({ href, title, tokens }) {
        const url = resolveLink(href, source, base)
        const outside = /^https?:/.test(url) ? ' rel="noopener"' : ''
        return `<a href="${escape(url)}"${title ? ` title="${escape(title)}"` : ''}${outside}>${this.parser.parseInline(tokens)}</a>`
      },
      image({ href, title, text }) {
        const file = path.join(DOCS, path.dirname(source), href)
        const [width, height] = webpSize(file)
        images.add(file)
        const phone = height > width
        const picture = `<img src="${base}images/${path.basename(file)}" alt="${escape(text)}" width="${width}" height="${height}" loading="lazy" decoding="async">`
        return `<figure class="shot${phone ? ' shot-phone' : ''}"><a href="${base}images/${path.basename(file)}" data-zoom>${picture}</a>${title ? `<figcaption>${escape(title)}</figcaption>` : ''}</figure>`
      },
      paragraph({ tokens }) {
        const html = this.parser.parseInline(tokens)
        const shots = tokens.filter((token) => token.type === 'image').length
        if (shots && tokens.every((t) => t.type === 'image' || !t.raw.trim())) {
          return shots > 1 ? `<div class="shots">${html}</div>\n` : `${html}\n`
        }
        return `<p>${html}</p>\n`
      },
      table(token) {
        const cell = (c, tag) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`
        const head = token.header.map((c) => cell(c, 'th')).join('')
        const rows = token.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`)
        return `<div class="table"><table><thead><tr>${head}</tr></thead><tbody>${rows.join('')}</tbody></table></div>\n`
      },
    },
  })
  const html = marked.parse(fs.readFileSync(path.join(DOCS, source), 'utf8'))
  return { html, headings, images }
}

/** What the search finds: one entry for each section of a page. */
export function searchEntries(page, { html, headings }) {
  const title = headings[0].text
  return html
    .split(/(?=<h[1-3][ >])/)
    .map((part) => {
      const [, level, id, name] = part.match(/^<h([1-3])(?: id="([^"]*)")?>(.*?)(?:<a class="anchor"|<\/h)/s) ?? []
      if (!level) return null
      const text = plain(part.replace(/^<h[1-3].*?<\/h[1-3]>/s, ''))
      return { url: page.path + (id ? `#${id}` : ''), page: title, title: plain(name), text }
    })
    .filter(Boolean)
}

/** The colors of the application, so that the website always looks like it. */
export function themeColors() {
  const css = fs.readFileSync(path.join(ROOT, 'frontend/src/index.css'), 'utf8')
  const block = (selector) => {
    const start = css.indexOf(`${selector} {`)
    if (start < 0) throw new Error(`${selector} is missing in frontend/src/index.css`)
    return css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  }
  return `:root {${block(':root')}}\n:root[data-theme='dark'] {${block(":root[data-theme='dark']")}}\n`
}

export function build(out, base = '/') {
  fs.rmSync(out, { recursive: true, force: true })
  const write = (file, content) => {
    const target = path.join(out, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend/package.json'), 'utf8')).version
  const shared = { base, version, sections: SECTIONS, repository: REPOSITORY }
  const images = new Set()
  const search = []
  PAGES.forEach((page, index) => {
    const content = render(page.source, base)
    content.images.forEach((image) => images.add(image))
    search.push(...searchEntries(page, content))
    const description = plain(content.html.match(/<p>(.*?)<\/p>/s)?.[1] ?? '')
    write(
      `${page.path}index.html`,
      layout({
        ...shared,
        page,
        content,
        description,
        previous: PAGES[index - 1],
        next: PAGES[index + 1],
        edit: `${REPOSITORY}/edit/main/docs/${page.source}`,
      })
    )
  })
  const shot = (name) => {
    const file = path.join(DOCS, 'user-guide/images', `${name}.webp`)
    images.add(file)
    const [width, height] = webpSize(file)
    return { src: `${base}images/${name}.webp`, width, height }
  }
  write('index.html', home({ ...shared, shot }))
  write('404.html', layout({
    ...shared,
    page: { path: '404.html', nav: 'Page not found' },
    content: {
      html: `<h1>Page not found</h1><p>This page does not exist, or it has moved. Use the menu or the search, or go to the <a href="${base}">start page</a>.</p>`,
      headings: [],
    },
    description: '',
  }))
  write('search.json', JSON.stringify(search))
  write('style.css', themeColors() + fs.readFileSync(path.join(HERE, 'theme/style.css'), 'utf8'))
  fs.copyFileSync(path.join(HERE, 'theme/site.js'), path.join(out, 'site.js'))
  fs.copyFileSync(path.join(ROOT, 'frontend/public/icons/icon-192.png'), path.join(out, 'icon.png'))
  fs.mkdirSync(path.join(out, 'images'), { recursive: true })
  for (const image of images) fs.copyFileSync(image, path.join(out, 'images', path.basename(image)))
  write('.nojekyll', '')
  return { pages: PAGES.length + 2, images: images.size }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { pages, images } = build(path.join(HERE, 'dist'), process.env.BASE_PATH || '/')
  console.log(`Built ${pages} pages with ${images} pictures in website/dist`)
}
