import { expect, it } from 'vitest'
import { LOCALE, localNumber } from '../language'

it('writes numbers as the browser does, with every choice of its own', () => {
  const choices: Intl.NumberFormatOptions[] = [
    {},
    { maximumFractionDigits: 1, useGrouping: false },
    { minimumFractionDigits: 2, maximumFractionDigits: 2 },
    { style: 'percent' },
  ]
  // Twice, as the second time takes the formatter of the first one.
  for (const options of [...choices, ...choices])
    for (const value of [0, -0.5, 0.05, 1234.567, 1e6])
      expect(localNumber(value, options)).toBe(value.toLocaleString(LOCALE, options))
})
