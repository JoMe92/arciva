import { describe, expect, it } from 'vitest'
import { computeLayout } from '../useCompactLayout'

describe('computeLayout', () => {
  it.each([
    ['phone portrait', 390, 844, true, false],
    ['phone landscape', 844, 390, true, true],
    ['large phone landscape', 1100, 430, true, true],
    ['tablet portrait', 820, 1180, true, false],
    ['tablet landscape', 1180, 820, false, false],
    ['desktop', 1440, 900, false, false],
  ])('%s', (_name, width, height, compact, short) => {
    expect(computeLayout(width, height)).toEqual({ compact, short })
  })
})
