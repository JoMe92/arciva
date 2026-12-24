import { describe, expect, it } from 'vitest'
import { createDefaultQuickFixState, createLayerLook, NEW_POINT_COLOR } from '../../quickFixState'
import { hslOf, stepsBeforePointColors } from '../pointColor'

it('gives hue, saturation and luminance of a color', () => {
  expect(hslOf([0.5, 0.5, 0.5])).toEqual({ hue: 0, saturation: 0, luminance: 0.5 })
  expect(hslOf([1, 1, 1]).saturation).toBe(0)
  expect(hslOf([1, 0, 0.5]).hue).toBeCloseTo(330)
  expect(hslOf([0, 0.5, 0.5])).toEqual({ hue: 180, saturation: 1, luminance: 0.25 })
})

describe('stepsBeforePointColors', () => {
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 1
  state.pointColors = [NEW_POINT_COLOR]
  state.vignette.amount = -1
  const look = createLayerLook()
  look.color.tint = 0.2
  look.pointColors = [NEW_POINT_COLOR]
  state.layers = [{ id: 'a', name: '', enabled: true, opacity: 1, look, mask: [] }]

  it('has only what the renderer applies earlier', () => {
    expect(stepsBeforePointColors(state, null).map(Object.keys)).toEqual([['exposure']])
    expect(stepsBeforePointColors(createDefaultQuickFixState(), null)).toEqual([])
  })

  it('has the edits of the whole photo before those of a layer', () => {
    expect(stepsBeforePointColors(state, 'a').map(Object.keys)).toEqual([
      ['exposure', 'pointColors'],
      ['color'],
    ])
  })
})
