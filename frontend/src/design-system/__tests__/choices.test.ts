// @vitest-environment node
import { parse } from 'postcss'
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* Keeps D107 to D113 of docs/design-system/findings.md from coming back:
   one form for a choice, for turning something on, and for a value on a scale. */

const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw' })
)
const CSS = Object.values(
  import.meta.glob<string>('/src/design-system/components.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
)[0]
const source = (path: string) => {
  const text = SOURCES[`/src/${path}`]
  if (text === undefined) throw new Error(`${path} is gone: take it out of this test`)
  return text
}

/** The files whose choices were repaired, each with its selection lists. Everything
 * else that they offer has at most four choices, or needs a second line. */
const LISTS: Record<string, [count: number, why: string]> = {
  'components/FreeSpaceDialog.tsx': [0, ''],
  'components/modals/DeleteModal.tsx': [0, ''],
  'components/modals/PhotoDateDialog.tsx': [0, ''],
  'components/modals/PhotoPlaceDialog.tsx': [1, 'the time zones'],
  'components/modals/ProjectFields.tsx': [0, ''],
  'features/color/NewFilmDialog.tsx': [0, ''],
  'features/creations/ExportCreationDialog.tsx': [0, ''],
  'features/creations/NewCreationDialog.tsx': [2, 'the formats, and up to 8 numbers of photos'],
  'features/creations/Panel.tsx': [1, 'the formats'],
  'features/workspace/MergeDialog.tsx': [0, ''],
  'features/workspace/PrintDialog.tsx': [2, '6 papers and 7 numbers of photos'],
  'features/workspace/components/CropControls.tsx': [0, ''],
  'features/workspace/components/ImportFromCard.tsx': [0, ''],
  'features/workspace/components/PhotoFinderFields.tsx': [1, 'the cameras and lenses'],
  'features/workspace/components/Slideshow.tsx': [0, ''],
  'features/workspace/components/VersionsTool.tsx': [0, ''],
  'features/workspace/modals/SocialMediaExportModal.tsx': [0, ''],
}

/** Every opening tag of this name, also when an arrow function in it has a ">". */
function tags(text: string, name: string): string[] {
  return [...text.matchAll(new RegExp(`<${name}\\b`, 'g'))].map(({ index }) => {
    let depth = 0
    let end = index
    for (; end < text.length; end++) {
      if (text[end] === '{') depth++
      else if (text[end] === '}') depth--
      else if (text[end] === '>' && depth === 0) break
    }
    return text.slice(index, end)
  })
}

/** How often each file has it. The numbers may only become smaller. */
function counts(find: (text: string) => number): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SOURCES)
      .map(([path, text]) => [path.replace('/src/', ''), find(text)] as const)
      .filter(([, count]) => count > 0)
  )
}
const above = (found: Record<string, number>, allowed: Record<string, number>) =>
  Object.entries(found)
    .filter(([path, count]) => count > (allowed[path] ?? 0))
    .map(([path, count]) => `${path}: ${count} instead of ${allowed[path] ?? 0}`)
const inputs = (kind: string) => (text: string) =>
  tags(text, 'input').filter((tag) => tag.includes(kind)).length

describe('one of several', () => {
  it('gives each view button and tab its own touch target (SPACE-2)', () => {
    // The library has no outer touch panel to enlarge the buttons.
    const targets = new Set<string>()
    parse(CSS).walkAtRules('media', (media) => {
      if (media.params !== '(pointer: coarse)') return
      media.walkRules((rule) => {
        const sizes = new Set<string>()
        rule.walkDecls((decl) => {
          if (decl.value === 'var(--spacing-control)') sizes.add(decl.prop)
        })
        if (sizes.has('min-width') && sizes.has('min-height'))
          rule.selectors.forEach((selector) => targets.add(selector))
      })
    })
    expect(targets).toContain('.view-segments button')
    expect(targets).toContain('.tab')
  })

  it('shares the mark inside a segment and the focus ring outside it (FORM-5, KEY-3)', () => {
    const rules = CSS.split('}')
    const chosen = rules.find((rule) => rule.includes('.segment:has(:checked)'))
    expect(chosen).toContain(".segment[aria-pressed='true']")
    expect(chosen).toContain('background-color: var(--surface-muted)')
    expect(chosen).toContain('box-shadow: inset 0 0 0 2px var(--primary)')

    const focus = rules.find((rule) => rule.includes('.segment:has(:focus-visible)'))
    expect(focus).toContain('.segment:focus-visible')
    expect(focus).toContain('outline: 2px solid var(--focus)')
    expect(focus).toContain('outline-offset: 2px')
  })

  it('is a selection list only where there are more than four', () => {
    const wrong = Object.entries(LISTS)
      .map(([path, [allowed]]) => [path, tags(source(path), 'select').length, allowed] as const)
      .filter(([, count, allowed]) => count > allowed)
    expect(wrong).toEqual([])
  })

  it('has no radio buttons but those of the shared elements', () => {
    expect(
      above(counts(inputs('type="radio"')), {
        'components/OptionCards.tsx': 1,
        'components/SegmentedChoice.tsx': 1,
        // The rows of a list: a piece of music has its own data.
        'features/creations/MusicDialog.tsx': 1,
        'design-system/Gallery.tsx': 1,
      })
    ).toEqual([])
  })

  // The browser scrolls to what gets the focus. Without an anchor, a hidden input stands
  // somewhere else, and a click moves the whole page (FORM-19).
  it('has its hidden inputs in an element that holds them', () => {
    let hidden = 0
    const wrong = Object.entries(SOURCES).flatMap(([path, text]) => {
      const elements = tags(text, '[A-Za-z][\\w.]*')
      return elements
        .filter((tag, at) => {
          if (!tag.startsWith('<input') || !/\b(sr-only|opacity-0)\b/.test(tag)) return false
          hidden++
          return !/\b(relative|absolute|fixed|sticky)\b/.test(elements[at - 1] ?? '')
        })
        .map(() => path)
    })
    expect(wrong).toEqual([])
    expect(hidden).toBeGreaterThan(1)
  })

  it('asks for the whole photo or a filled place in one form and one order', () => {
    const fills = Object.entries(SOURCES).filter(([, text]) =>
      /value: 'fill', label: t\('Fill'\)/.test(text)
    )
    expect(fills.length).toBeGreaterThan(3)
    const wrong = fills.filter(
      ([, text]) => text.indexOf("t('Whole photo')") > text.indexOf("t('Fill')")
    )
    expect(wrong.map(([path]) => path)).toEqual([])
    expect(
      Object.keys(counts((text) => (text.match(/t\(\s*'Fill the [^']*edges/g) ?? []).length))
    ).toEqual([])
  })

  it('has the look of a field where it is a list', () => {
    const hasField = (tag: string) =>
      tag.includes('className=') ? /className="field[ "]/.test(tag) : tag.includes('{...field}')
    const wrong = Object.keys(LISTS).flatMap((path) =>
      tags(source(path), 'select')
        .filter((tag) => !hasField(tag))
        .map(() => path)
    )
    expect(wrong).toEqual([])
    const bare = [
      'components/modals/PhotoDateDialog.tsx',
      'features/workspace/components/PhotoFinderFields.tsx',
    ].flatMap((path) => tags(source(path), 'input').filter((tag) => !hasField(tag)))
    expect(bare).toEqual([])
    expect(CSS).toContain('.field--compact {')
  })
})

describe('any of several', () => {
  it('is a chip only where it turns something on and off', () => {
    const wrong = Object.entries(SOURCES).flatMap(([path, text]) =>
      [...tags(text, 'button'), ...tags(text, 'a'), ...tags(text, 'Link')]
        .filter((tag) => /className=[^>]*["'`\s]chip["'`\s]/.test(tag))
        .filter((tag) => !tag.includes('aria-pressed'))
        .map(() => path)
    )
    expect(wrong).toEqual([])
    // These start something.
    for (const path of [
      'components/modals/PhotoPlaceDialog.tsx',
      'features/workspace/components/VersionsTool.tsx',
    ])
      expect(source(path)).not.toMatch(/["'`\s]chip["'`\s]/)
    expect(source('components/modals/ProjectFields.tsx')).toContain('className="chip"')
  })
})

describe('on and off', () => {
  it('is a switch only in its row', () => {
    expect(
      above(counts(inputs('role="switch"')), {
        'components/SwitchRow.tsx': 1,
      })
    ).toEqual([])
  })

  it('is no checkbox in the tools for editing, but for the tick of a layer', () => {
    const tools = counts(inputs('type="checkbox"'))
    const wrong = Object.entries(tools).filter(([path]) =>
      /workspace\/components\/(QuickFix\w*|\w+Tools?|BrushControls)\.tsx$/.test(path)
    )
    expect(wrong).toEqual([['features/workspace/components/LayersTool.tsx', 1]])
  })

  it('is a checkbox in one size where a dialog sends it', () => {
    const wrong = Object.keys(LISTS).flatMap((path) =>
      tags(source(path), 'input')
        .filter((tag) => tag.includes('type="checkbox"'))
        .filter((tag) => !tag.includes('className="accent-primary"'))
        .map(() => path)
    )
    expect(wrong).toEqual([])
    expect(source('features/workspace/components/ImportFromCard.tsx')).not.toContain('SwitchRow')
  })
})

describe('a value on a scale', () => {
  it('is the shared slider', () => {
    expect(
      above(counts(inputs('type="range"')), {
        'features/workspace/components/QuickFixSlider.tsx': 1,
      })
    ).toEqual([])
  })
})
