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

  it('knows the contrast of black and white', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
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
