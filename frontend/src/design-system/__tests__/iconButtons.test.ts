// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* BTN-8: an icon alone is enough only for what everybody knows, and then a mouse can ask for its
   name. What only a person can see, such as a word that is hidden on a phone, is not found here. */

const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw' })
)

type IconButton = { path: string; tag: string; label: string }

/** Every button that has a name, but shows no text. */
function iconButtons(path: string, text: string): IconButton[] {
  return [...text.matchAll(/<button\b/g)].flatMap(({ index }) => {
    let depth = 0
    let end = index
    for (; end < text.length; end++) {
      if (text[end] === '{') depth++
      else if (text[end] === '}') depth--
      else if (text[end] === '>' && depth === 0) break
    }
    const tag = text.slice(index, end)
    const content = text.slice(end + 1, text.indexOf('</button>', end))
    // Any text, or a value that could be one. A comment is none, and a photo needs no word.
    const shown = content.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    const hasText =
      /<(img|StripImage)\b|\b(t|say|count\w*)\(|>\s*[A-Za-z]/.test(shown) ||
      /[{:]\s*(children|content|text|tag|(only|fact)\.\w+|\w*[tT]itle|\w*\.?name|(\w+ \?\? )?\w*[lL]abel)\s*\}/.test(
        shown
      )
    const label = tag.match(/aria-label=(?:"([^"]*)"|\{([\s\S]*?)\}\s+(?=[\w-]+=|$))/)
    return hasText || !label || text[end - 1] === '/'
      ? []
      : [{ path: path.slice('/src/'.length), tag, label: label[1] ?? label[2] }]
  })
}

const all = Object.entries(SOURCES).flatMap(([path, text]) => iconButtons(path, text))

/** Files that are written anew at the moment, and the page for visitors, which is one of them. */
const LATER =
  /^(visitor|features\/(agent|galleries|things)|pages\/(People|Person|WhereElse|Gall|SharedG))/

/** What is no icon: a title over it would only be in the way. */
const PICTURES: Record<string, string> = {
  'features/color/ChartPhoto.tsx': 'the corners to drag on the photo',
  'features/creations/PageOverview.tsx': 'the picture of a page',
  'features/workspace/ProjectWorkspace.tsx': 'the lines that make a panel wider',
}

describe('buttons without a word (BTN-8)', () => {
  it('have a title, unless they are a picture', () => {
    expect(all.length).toBeGreaterThan(30)
    const silent = all.filter(({ tag, path }) => !/\btitle=/.test(tag) && !LATER.test(path))
    expect(
      silent.filter(({ path }) => !(path in PICTURES)).map(({ path, label }) => `${path}: ${label}`)
    ).toEqual([])
    expect([...new Set(silent.map(({ path }) => path))].sort()).toEqual(Object.keys(PICTURES))
  })
})
