import { describe, expect, it } from 'vitest'
import { atStrength } from '../lookStrength'
import { createDefaultQuickFixState } from '../quickFixState'

describe('values of a weaker look', () => {
  it('go from the photo without edits to the look', () => {
    const vivid = createDefaultQuickFixState()
    vivid.exposure.contrast = 1.15
    vivid.color.vibrance = 0.3
    const half = atStrength(vivid, 0.5)
    expect(half.exposure.contrast).toBeCloseTo(1.075)
    expect(half.color.vibrance).toBeCloseTo(0.15)
    expect(atStrength(vivid, 1)).toBe(vivid)
  })

  it('keep hues and the shape, and bend curves less', () => {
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
})
