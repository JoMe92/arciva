import { expect, it } from 'vitest'

/*
 * Keeps dates and numbers in one form: "Dates and numbers" in
 * docs/design-system/patterns.md. Only shared/format.ts writes them.
 */

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

/**
 * `format.ts` stands on these two: `LOCALE` and `fixed` are in the first, and `count`
 * in the second chooses between one and many.
 */
const GROUND = ['/shared/format.ts', '/shared/language.ts', '/shared/i18n.ts']

/** Lines that match, as "path: number". */
const found = (pattern: RegExp, skip: RegExp | null = null) =>
  Object.entries(SOURCES)
    .filter(([path]) => !GROUND.some((name) => path.endsWith(name)))
    .flatMap(([path, text]) => {
      const lines = text.split('\n').filter((line) => pattern.test(line) && !skip?.test(line))
      return lines.length ? [`${path.replace('/src/', '')}: ${lines.length}`] : []
    })
    .sort()

const total = (places: string[]) =>
  places.reduce((sum, place) => sum + Number(place.split(': ')[1]), 0)

/*
 * What is left is in files that others changed at the same time. Lower the number when
 * you repair some, never raise it:
 *
 * features/hub/components/ImportStatus.tsx 5 ·
 * features/hub/ImageHubBrowser.tsx 2 · features/ai/SearchSettings.tsx 3 ·
 * features/workspace/components/ImportDialog.tsx 3 ·
 * features/workspace/components/Sidebar.tsx 2 · components/FreeSpaceDialog.tsx 1 ·
 * features/ai/AiSettings.tsx 1 · features/ai/AnalysisStatus.tsx 1 ·
 * features/hub/components/ImportQueueDialog.tsx 1 ·
 * features/things/RecognitionSettings.tsx 1.
 * shared/droppedFiles.ts 1 sorts names and writes nothing, and shared/dateScale.ts 1 names
 * the date in the handle of a long list.
 */
it('writes no more dates and numbers by itself than before', () => {
  const places = found(/toLocale(Date|Time)?String\(|\bIntl\.\w+\(/)
  expect(total(places), places.join('\n')).toBeLessThanOrEqual(21)
})

/*
 * `Number(value.toFixed(4))` shortens a number for a calculation and is no text. Of the
 * rest, three draw the path of a curve (photoTones.ts, layers/brush.ts, SplineUtils.ts).
 * Texts are left in QuickFixSlider.tsx and in the gallery of the design system.
 */
it('writes no more numbers with toFixed than before', () => {
  const places = found(/\.toFixed\(/, /Number\(/)
  expect(total(places), places.join('\n')).toBeLessThanOrEqual(5)
})

/* The sign and the space before it come from `formatPercent`. */
it('writes no percent signs into a text', () => {
  const places = found(/t\(\s*'[^']*(\{\w+\}|\d) ?%/)
  expect(places).toEqual([])
})

/* "{percent} %" in the markup and `${…} %` in a text. In a template without a space, it is CSS. */
it('writes no percent signs beside a value', () => {
  expect(found(/\} %|\)\}%/, /`[^`]*\}%/)).toEqual([])
})

/* Without `formatNumber`, 1234 has no sign for the thousands. */
it('writes no number of photos as it is', () => {
  expect(found(/>\{([\w.]+\.)?(count|photos|total)\}</)).toEqual([])
})
