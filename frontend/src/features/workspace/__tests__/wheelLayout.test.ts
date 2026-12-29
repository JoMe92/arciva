import { describe, expect, it } from 'vitest'
import { wheelLayout, type WheelRoom } from '../components/wheelLayout'

const room = (change: Partial<WheelRoom>): WheelRoom => ({
  width: 288,
  height: 0,
  scale: 1,
  touch: false,
  ...change,
})

describe('the place of the wheels', () => {
  // The areas for tools as they are on these screens.
  it.each([
    ['390 × 844', { width: 358, height: 311, touch: true }, 'beside', 'beside'],
    ['360 × 640', { width: 328, height: 193, touch: true }, 'row', 'low'],
    ['844 × 390', { width: 325, height: 224, touch: true }, 'row', 'beside'],
    ['1024 × 768', { height: 196 }, 'row', 'beside'],
    ['1440 × 900', { height: 328 }, 'below', 'below'],
    ['1440 × 1300', { height: 728 }, 'full', 'below'],
  ] as const)('has all four in sight at %s', (_, area, form, controls) => {
    const layout = wheelLayout(room(area))
    expect(layout.form).toBe(form)
    expect(layout.large.controls).toBe(controls)
    const { touch, height } = room(area)
    const name = touch ? 44 : 36
    const rows = form === 'row' ? 1 : 2
    const below = form === 'beside' ? 0 : name + (form === 'full' ? (touch ? 80 : 42) : 0)
    // With the title above them.
    expect(56 + rows * (layout.small + below) + (rows - 1) * 12).toBeLessThanOrEqual(height)
    expect(layout.small).toBeGreaterThanOrEqual(64)
    expect(layout.large.wheel).toBeGreaterThan(layout.small)
    expect(layout.large.height).toBeLessThanOrEqual(height)
  })

  it('has a lower form of the large wheel beside a layer', () => {
    const { large } = wheelLayout(room({ height: 108 }))
    expect(large).toMatchObject({ controls: 'low', wheel: 92, height: 106 })
  })

  it('has room for everything if the height is not known', () => {
    expect(wheelLayout(room({}))).toMatchObject({ form: 'full', small: 138 })
  })

  it('gives the names all of their room with large text', () => {
    expect(wheelLayout(room({ width: 256, scale: 2 })).form).toBe('below')
  })

  it('keeps the wheels smaller than the screen with large text', () => {
    const layout = wheelLayout(room({ width: 326, height: 161, scale: 2, touch: true }))
    expect(layout).toMatchObject({ form: 'below', small: 112, large: { wheel: 144 } })
  })
})
