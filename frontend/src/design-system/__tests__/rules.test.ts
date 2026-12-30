// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* Keeps the findings of docs/design-system/findings.md from coming back. */

const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**'], { query: '?raw' })
)
const FINDINGS = Object.values(
  import.meta.glob<string>('../../../../docs/design-system/findings.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
)[0]
const TESTS = [
  // A file does not find itself.
  '/rules.test.ts',
  ...Object.keys(import.meta.glob('/src/**/*.test.{ts,tsx}')),
  ...Object.keys(import.meta.glob('../../../../backend/tests/*.py')),
]

/** Where the pattern is, with the number of times. */
const found = (pattern: RegExp, only: (path: string) => boolean = () => true) =>
  Object.entries(SOURCES)
    .filter(([path]) => only(path))
    .flatMap(([path, text]) => {
      const count = [...text.matchAll(pattern)].length
      return count ? [{ path, count }] : []
    })
const total = (places: { count: number }[]) => places.reduce((sum, { count }) => sum + count, 0)

/** Pages that are part of the navigation. Those for visitors, for the login
 * and for photos that another application sends are not. */
const inNavigation = (path: string) =>
  path.includes('/pages/') && SOURCES[path].includes('<AppHeader') && !path.endsWith('/Share.tsx')

const SHARED_BUTTON = /\b(btn|icon-button|chip|nav-link|color-swatch|choice-tile)\b/
const ownButtons = () =>
  Object.values(SOURCES)
    .flatMap((text) => text.match(/<button\b[^>]*?className=(?:"[^"]*"|\{`[^`]*`\})/g) ?? [])
    .filter((button) => /\b(rounded|border)\b/.test(button) && !SHARED_BUTTON.test(button)).length

describe('rules of the design system', () => {
  it.each([
    [
      'titles of pages outside of PageTitle',
      /<h1[^>]*className="[^"]*\btext-(xl|2xl|lg)\b/g,
      inNavigation,
    ],
    [
      'own edges of a page instead of .page',
      /mx-auto[^"]*max-w-(6xl|3xl|2xl)[^"]*lg:p/g,
      inNavigation,
    ],
    [
      'requests without the words for a missing connection',
      /(?<![\w.`])fetch\(/g,
      // Files are loaded by the editor and its workers, which say themselves what failed.
      (path: string) => /shared\/api\/(?!send|files)/.test(path),
    ],
    [
      'alerts of the browser',
      /window\.(alert|confirm)\(/g,
      (path: string) => !path.endsWith('shared/downloads.ts'),
    ],
    [
      'dates in the language of the browser instead of the interface',
      /(DateTimeFormat|toLocale(Date|Time)?String)\((undefined|'default'|\))/g,
      () => true,
    ],
    ['texts below 11 px', /text-\[(\d|10)px\]/g, () => true],
    [
      'words in the bars of a phone that do not grow with the letters',
      /rounded-xl[^"'`]*text-\[\d+px\]/g,
      () => true,
    ],
    ['a look of its own for progress', /<progress[^>]*className/g, () => true],
    ['the pale focus ring', /(outline|ring)-\[var\(--focus-ring/g, () => true],
    ['"image" where a photo is meant', /\} images? selected|> ?Batch ?</g, () => true],
  ])('has no %s', (_, pattern, where) => {
    expect(found(pattern, where)).toEqual([])
  })

  // What older code still does. Lower the number when you repair some, never raise it.
  it.each([
    ['colors with a value behind the comma', 328, () => total(found(/\[var\(--[\w-]+,\s*#/g))],
    ['levels as numbers', 12, () => total(found(/\bz-\[\d+\]/g))],
    ['buttons from single classes', 18, ownButtons],
  ])('has not more %s than before', (_, limit, count) => {
    expect(count()).toBeLessThanOrEqual(limit)
  })

  it('knows every finding by one number, and the test that guards it', () => {
    const rows = FINDINGS.split('\n').filter((line) => /^\| D\d+ /.test(line))
    const numbers = rows.map((row) => row.split('|')[1].trim())
    expect(numbers.length).toBeGreaterThan(20)
    expect(new Set(numbers).size).toBe(numbers.length)
    const guards = [...FINDINGS.matchAll(/`(\w+\.(?:test\.tsx?|py))`/g)].map((match) => match[1])
    expect(guards.filter((name) => !TESTS.some((path) => path.endsWith(`/${name}`)))).toEqual([])
    const repaired = FINDINGS.slice(FINDINGS.indexOf('## Repaired'), FINDINGS.indexOf('## Limits'))
    for (const row of repaired.split('\n').filter((line) => /^\| D/.test(line)))
      expect(row).toMatch(/(Eye|Audit|`[\w.]+`) \|$/)
  })
})
