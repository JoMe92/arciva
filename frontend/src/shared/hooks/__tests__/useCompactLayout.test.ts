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

  it('has less room if the letters are larger, as the styles have it too (LAY-14)', () => {
    expect(computeLayout(1440, 900, 32)).toEqual({ compact: true, short: false })
    expect(computeLayout(1440, 900, 20).compact).toBe(false)
    const styles = Object.values(
      import.meta.glob<string>(['../../../index.css', '../../../design-system/*.css'], {
        eager: true,
        query: '?raw',
        import: 'default',
      })
    ).join('\n')
    expect(styles).toContain('(min-width: 64rem)')
    // A width in px would not change with the letters.
    expect(styles.match(/@media[^{]*width: \d+px/g)).toBeNull()
  })
})
