import { describe, expect, it } from 'vitest'
import { MIN_PHOTO_WIDTH, fitPanels, type Side } from '../panelFit'

const left = { open: true, width: 260, min: 240 }
const right = { open: true, width: 320, min: 280 }
const fit = (room: number | null, asked: Side | null = null, l = left, r = right) =>
  fitPanels(room, l, r, 56, asked)

describe('fitPanels', () => {
  it('keeps what the user has chosen while there is room', () => {
    expect(fit(null)).toEqual({ left: 260, right: 320 })
    expect(fit(260 + 320 + MIN_PHOTO_WIDTH)).toEqual({ left: 260, right: 320 })
  })

  it('sets the left panel aside first, then narrows the right one, then sets both aside', () => {
    expect(fit(800)).toEqual({ left: null, right: 320 })
    expect(fit(700)).toEqual({ left: null, right: 284 })
    expect(fit(616)).toEqual({ left: null, right: null })
  })

  it('shows one panel on request, in place of the other', () => {
    expect(fit(616, 'right')).toEqual({ left: null, right: 280 })
    expect(fit(700, 'left')).toEqual({ left: 260, right: null })
  })

  it('leaves closed panels closed', () => {
    const closed = { open: false }
    expect(fit(500, null, { ...left, ...closed }, { ...right, ...closed })).toEqual({
      left: null,
      right: null,
    })
  })
})
