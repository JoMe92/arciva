import { describe, expect, it } from 'vitest'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import { atStrength, strengthOf } from '../lookStrength'
import { createDefaultQuickFixState, withFraming } from '../quickFixState'

const plain = createDefaultQuickFixState()

describe('look strength', () => {
  it('goes from the photo without edits to the look', () => {
    const vivid = BUILT_IN_LOOKS[0].state
    const half = atStrength(vivid, 0.5)
    expect(half.exposure.contrast).toBeCloseTo(1.075)
    expect(half.color.vibrance).toBeCloseTo(0.15)
    expect(atStrength(vivid, 1)).toBe(vivid)
  })

  it('keeps hues and the shape, and bends curves less', () => {
    const look = createDefaultQuickFixState()
    look.splitToning = { ...look.splitToning, shadowHue: 210, shadowSat: 0.4 }
    look.vignette = { amount: -0.5, midpoint: 0.2, roundness: 0.8, feather: 0.9 }
    look.curves.master = [
      { x: 0, y: 0.2 },
      { x: 1, y: 1 },
    ]
    look.colorGrading.shadows = { hue: 120, saturation: 0.6, luminance: 0 }
    const half = atStrength(look, 0.5)
    expect(half.splitToning).toMatchObject({ shadowHue: 210, shadowSat: 0.2 })
    expect(half.vignette).toMatchObject({ amount: -0.25, midpoint: 0.2 })
    expect(half.curves.master[0]).toEqual({ x: 0, y: 0.1 })
    expect(half.colorGrading.shadows).toMatchObject({ hue: 120, saturation: 0.3 })
  })

  it.each(BUILT_IN_LOOKS)('recognizes $name again, on a cropped photo as well', ({ state }) => {
    const photo = createDefaultQuickFixState()
    photo.crop.rotation = 4
    for (const share of [1, 0.73, 0.1])
      expect(strengthOf(state, withFraming(atStrength(state, share), photo))).toBe(share)
    expect(strengthOf(state, plain)).toBeNull()
    const other = withFraming(atStrength(state, 0.5), photo)
    other.exposure.exposure = 1
    expect(strengthOf(state, other)).toBeNull()
  })
})
