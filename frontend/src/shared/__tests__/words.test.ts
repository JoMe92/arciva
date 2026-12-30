// @vitest-environment node
import { sourceFiles } from './sourceFiles'
import { expect, it } from 'vitest'

const files = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw' })
)

/** Words of the list in docs/design-system/patterns.md, which came back several times. */
const OLD = [
  'Auto enhance',
  'Total images',
  'Key Data',
  'K1 (Main)',
  'K2 (Fine)',
  'Sharpen Amount',
  'Previous image',
  'Next image',
  'Change date',
  'Move back to the projects',
  'Clear all filters',
  'Stack RAW pairs',
]

it('names things as the list of words does', () => {
  expect(Object.keys(files).length).toBeGreaterThan(50)
  const found = Object.entries(files).flatMap(([name, text]) =>
    OLD.filter((word) => text.includes(word)).map((word) => `${name}: ${word}`)
  )
  expect(found).toEqual([])
})
