// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { expect, it } from 'vitest'

/* Keeps D169 to D171 of docs/design-system/findings.md from coming back. */

const SOURCES = sourceFiles(
  import.meta.glob('/src/features/{workspace,hub}/**/*.tsx', { query: '?raw' })
)
const source = (name: string) => {
  const text = SOURCES[`/src/features/workspace/components/${name}.tsx`]
  if (text === undefined) throw new Error(`${name} is gone: take it out of this test`)
  return text
}

it('chooses with the shared parts in the tools for editing (FORM-5, FORM-6)', () => {
  expect(source('RetouchTool')).toMatch(/<SegmentedChoice[^>]*\slabel=\{t\('What to remove'\)\}/)
  expect(source('MaskTools')).toMatch(/<ViewSegments[^>]*\slabel=\{t\('What the tools do'\)\}/)
  expect(source('tools/GrainGroup')).toMatch(/<SegmentedChoice[^>]*\slabel=\{t\('Size'\)\}/)
  expect(source('QuickFixCurves')).toContain('<ViewSegments')
  expect(source('QuickFixHSL')).toContain('className="color-swatch')
})

it('has no text that is a button without its class (BTN-2)', () => {
  const tools = Object.keys(SOURCES)
    .map((path) => path.match(/workspace\/components\/((?:tools|parts)\/\w+)\.tsx$/)?.[1])
    .filter((name) => name !== undefined)
  expect(tools.length).toBeGreaterThan(10)
  for (const name of ['RetouchTool', 'QuickFixCurves', 'QuickFixHSL', 'QuickFixPanel', ...tools])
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

it('filters with chips, in a project as in the library (FORM-7)', () => {
  const dialog = source('TopBar').slice(source('TopBar').indexOf('function FiltersDialog'))
  expect(dialog).not.toContain('type="checkbox"')
  expect(dialog.match(/<FilterChip/g)?.length).toBeGreaterThan(5)
  const library = SOURCES['/src/features/hub/ImageHubBrowser.tsx']
  expect(library).toMatch(/aria-pressed=\{active\}[\s\S]{0,400}className="chip"/)
})

it('has fields, buttons and badges of the design system around the photos (BTN-2, FB-15)', () => {
  const files = [
    source('TopBar'),
    source('Sidebar'),
    source('InspectorPanel'),
    SOURCES['/src/features/hub/ImageHubBrowser.tsx'],
    SOURCES['/src/features/hub/components/AssetTile.tsx'],
  ]
  for (const text of files) {
    expect(text).not.toMatch(/rounded-full (border|bg-black)[^"`]*\btext-(\[1\dpx\]|sm|xs)/)
    expect(text).not.toMatch(/font-semibold underline"/)
  }
  expect(source('Sidebar').match(/<Field\b/g)).toHaveLength(3)
})
