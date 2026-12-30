// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'
import { COLOR_PAIRS, contrast } from '../colors'

const CSS = import.meta.glob<string>(['/src/index.css', '/src/design-system/*.css'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const DOCS = import.meta.glob<string>('../../../../docs/design-system/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw' })
)
const COMPONENTS = Object.keys(import.meta.glob('/src/**/*.tsx'))
const css = Object.values(CSS).join('\n')

const colors = (block: string) => {
  const css = CSS['/src/index.css']
  const from = css.indexOf(`\n${block} {`)
  expect(from).toBeGreaterThan(-1)
  const text = css.slice(from, css.indexOf('\n}', from))
  return Object.fromEntries(
    [...text.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [match[1], match[2]])
  )
}

describe('design system', () => {
  const light = { ...colors(':root'), '--on-photo': '#ffffff', '--photo-backdrop': '#161513' }
  const dark = { ...light, ...colors(":root[data-theme='dark']") }

  it('uses the card radius for fields and keeps search fields round (SHAPE-1)', () => {
    expect(css).toMatch(/\.field\s*\{[^}]*border-radius:\s*var\(--radius-card\)/)
    expect(css).toMatch(/input\[type='color'\]\s*\{[^}]*border-radius:\s*var\(--radius-card\)/)
    expect(css).toMatch(/\.field--search\s*\{[^}]*border-radius:\s*9999px/)
  })

  it('has no class for components in a place where it overrules the design system', () => {
    // Styles outside of a layer win, however exact those inside of it are.
    const outside = CSS['/src/index.css']
    for (const name of ['btn', 'icon-button', 'field', 'card', 'badge', 'switch'])
      expect(outside).not.toMatch(new RegExp(`^\\.${name}\\b`, 'm'))
  })

  it('keeps a full touch target for each rating icon (SPACE-2)', () => {
    expect(css).toMatch(/--spacing-rating:\s*44px;/)
  })

  it('knows the contrast of black and white', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
  })

  it('checks field outlines and both parts of the slider on their surrounding surfaces', () => {
    expect(css).toMatch(/\.field\s*\{[^}]*border: 1px solid var\(--field-border\)/)
    for (const on of ['--field-border', '--slider-track', '--slider-fill']) {
      expect(css).toContain(`--color-${on.slice(2)}: var(${on});`)
      for (const below of ['--surface', '--surface-subtle', '--surface-muted', '--surface-hover']) {
        expect(COLOR_PAIRS).toContainEqual(expect.objectContaining({ on, below, min: 3 }))
      }
    }
    expect(COLOR_PAIRS).toContainEqual(
      expect.objectContaining({ on: '--slider-fill', below: '--slider-track', min: 3 })
    )
  })

  it.each([
    ['light', light],
    ['dark', dark],
  ])('has readable pairs of colors in the %s theme', (_, theme: Record<string, string>) => {
    const tooPale = COLOR_PAIRS.map(({ on, below, min }) => ({
      pair: `${on} on ${below}`,
      min,
      ratio: contrast(theme[on], theme[below]),
    })).filter(({ ratio, min }) => !(ratio >= min))
    expect(tooPale).toEqual([])
  })

  // Tailwind makes no class for a color it does not know, and says nothing about it.
  it('has every color of a surface that a component uses', () => {
    const known = new Set([...css.matchAll(/--color-(surface[\w-]*):/g)].map((match) => match[1]))
    expect(known.size).toBeGreaterThan(1)
    const unknown = Object.entries(SOURCES).flatMap(([path, source]) =>
      [...source.matchAll(/(?<![\w-])(?:bg|text|border|from|to)-(surface[a-z-]*)/g)]
        .filter((match) => !known.has(match[1]))
        .map((match) => `${path}: ${match[0]}`)
    )
    expect(unknown).toEqual([])
  })

  it('uses neutral grays in both themes and for every fixed photo ground', () => {
    expect(css).toContain('--color-photo-ground: var(--photo-ground);')
    expect(css).toContain('--color-photo-fullscreen: var(--photo-fullscreen);')
    expect(css).toContain('--photo-fullscreen: #000000;')
    const choices = ['light', 'medium', 'dark'].map((name) => `:root[data-photo-ground='${name}']`)
    for (const selector of [':root', ":root[data-theme='dark']", ...choices]) {
      expect(colors(selector)['--photo-ground']).toMatch(/^#([0-9a-f]{2})\1\1$/i)
    }
  })

  it('keeps white controls legible even over a white photo', () => {
    const opacity = Number(css.match(/--photo-control: rgb\(0 0 0 \/ ([\d.]+)\);/)?.[1])
    const channel = Math.round(255 * (1 - opacity)).toString(16).padStart(2, '0')
    expect(contrast(light['--on-photo'], `#${channel.repeat(3)}`)).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps map failures above Leaflet controls inside the map (SHAPE-3)', () => {
    expect(css).toMatch(/\.photo-map \{[^}]*isolation: isolate/)
    for (const map of ['PlacePicker', 'PlacesMap']) {
      const component = SOURCES[`/src/features/hub/components/${map}.tsx`]
      expect(component).toMatch(/role="alert"[^>]*z-\(--layer-raised\)/)
    }
  })

  it('has the fixed colors that the pairs are checked with', () => {
    expect(css).toContain('--on-photo: #ffffff;')
    expect(css).toContain('--photo-backdrop: #161513;')
  })

  // A page about something that was renamed or removed misleads everybody who builds with it.
  it('only documents what exists', () => {
    const docs = Object.values(DOCS)
    expect(docs.length).toBeGreaterThan(3)
    const code = docs
      .flatMap((text) => [...text.replace(/```.*?```/gs, '').matchAll(/`([^`\n]+)`/g)])
      .map((match) => match[1])
      .join('\n')
    const missing = (pattern: RegExp, exists: (name: string) => boolean) =>
      [...new Set([...code.matchAll(pattern)].map((match) => match[1]))].filter(
        (name) => !exists(name)
      )
    expect(missing(/(?<!\w)(--[a-z][\w-]*)/g, (name) => css.includes(`${name}:`))).toEqual([])
    expect(
      missing(/^\.([a-z][\w-]*)$/gm, (name) => new RegExp(`\\.${name}(?![\\w-])`).test(css))
    ).toEqual([])
    expect(
      missing(/([A-Z]\w+\.tsx)/g, (name) => COMPONENTS.some((path) => path.endsWith(`/${name}`)))
    ).toEqual([])
  })
})
