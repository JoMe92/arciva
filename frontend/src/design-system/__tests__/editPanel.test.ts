import { expect, it } from 'vitest'

/* Keeps D134 of docs/design-system/findings.md from coming back. */

const SOURCES = import.meta.glob<string>('/src/features/workspace/components/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
})
const source = (name: string) => {
  const text = SOURCES[`/src/features/workspace/components/${name}.tsx`]
  if (text === undefined) throw new Error(`${name} is gone: take it out of this test`)
  return text
}

it('chooses with the shared parts in the tools for editing (FORM-5, FORM-6)', () => {
  expect(source('RetouchTool')).toMatch(/<SegmentedChoice[^>]*\slabel=\{t\('What to remove'\)\}/)
  expect(source('MaskTools')).toMatch(/<SegmentedChoice[^>]*\slabel=\{t\('Tapping'\)\}/)
  expect(source('QuickFixPanel')).toMatch(/<SegmentedChoice[^>]*\slabel=\{t\('Size'\)\}/)
  expect(source('QuickFixCurves')).toContain('<ViewSegments')
  expect(source('QuickFixHSL')).toContain('className="color-swatch"')
})

it('has no text that is a button without its class (BTN-2)', () => {
  for (const name of ['RetouchTool', 'QuickFixCurves', 'QuickFixHSL', 'QuickFixPanel'])
    expect(source(name), name).not.toMatch(/hover:underline|underline-offset|bg-black\/5/)
})

it('opens and closes with the arrow on the left (LAY-16)', () => {
  for (const name of ['PanelSection', 'QuickFixGroup']) {
    const text = source(name)
    const button = text.slice(text.indexOf('aria-expanded={open}'))
    expect(button.indexOf('<ChevronRightIcon'), name).toBeLessThan(
      button.search(/\{(label|title)\}/)
    )
  }
})
