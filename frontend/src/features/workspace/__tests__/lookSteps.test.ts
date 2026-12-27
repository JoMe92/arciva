import { describe, expect, it } from 'vitest'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import {
  applyLook,
  categoryOf,
  editsForLook,
  LOOK_CATEGORIES,
  partsOf,
  previewOf,
  valuesOfParts,
  type Look,
} from '../lookSteps'
import {
  areQuickFixStatesEqual,
  copyChangedGroups,
  copyGroups,
  createDefaultQuickFixState,
  groupsToCopy,
  hasLook,
  quickFixStateFromApi,
  quickFixStateToPayload,
  resetQuickFixGroup,
  withFraming,
  withoutLook,
  type QuickFixState,
} from '../quickFixState'

const TABLE = 'a'.repeat(64)
const photo = (edit?: (state: QuickFixState) => void) => {
  const state = createDefaultQuickFixState()
  edit?.(state)
  return state
}
const look = (adjustments: Look['adjustments'], id = 'l1'): Look => ({
  id,
  name: 'Evening',
  category: '',
  adjustments,
})
const warm = look({ color: { temperature: 0.4, tint: 0 } })
const stepOf = ({ adjustments }: Look) => ({ adjustments })
const layer = (name: string, more = {}) => ({
  id: name,
  name,
  enabled: true,
  opacity: 1,
  adjustments: { exposure: { exposure: 0.2 } },
  mask: [],
  ...more,
})

describe('a look as a step', () => {
  it('leaves the sliders alone, and can be changed for another one and taken away', () => {
    const own = photo((state) => {
      state.exposure.exposure = 0.5
      state.color.temperature = -0.1
      state.crop.rotation = 4
    })
    const with1 = applyLook(own, warm, false)
    expect({ ...with1, look: null }).toEqual(own)
    expect(with1.look).toMatchObject({ id: 'l1', strength: 1, adjustments: warm.adjustments })
    const with2 = applyLook(with1, look({ clarity: { amount: 1 } }, 'l2'), false)
    expect(with2.look?.adjustments).toEqual({ clarity: { amount: 1 } })
    expect(applyLook(with2, null, false)).toEqual(own)
  })

  it('does nothing if the photo has it already, and keeps the strength for new values', () => {
    const own = applyLook(photo(), warm, false)
    own.look!.strength = 0.4
    expect(applyLook(own, warm, false)).toBe(own)
    const next = applyLook(own, look({ clarity: { amount: 1 } }), false)
    expect(next.look).toMatchObject({ strength: 0.4, adjustments: { clarity: { amount: 1 } } })
  })

  it('takes what cannot be mixed in to its own place', () => {
    const old = look({
      profile: 'velvia',
      denoise: { luminance: 0.4, color: 0 },
      color: { temperature: 0.1 },
      layers: [layer('Edge'), layer('Face', { mask: [{ type: 'brush', strokes: [] }] })],
    })
    const own = photo((state) => {
      state.detail.denoiseColor = 0.2
      state.layers = quickFixStateFromApi({ layers: [layer('Sky')] })!.layers
    })
    const raw = applyLook(own, old, true)
    expect(raw.profile).toEqual({ id: 'velvia' })
    expect(raw.detail).toEqual(own.detail)
    expect(raw.look?.adjustments).toEqual({ color: { temperature: 0.1 } })
    expect(raw.layers.map(({ name }) => name)).toEqual(['Edge', 'Sky'])
    expect(applyLook(own, old, false).profile).toEqual({ id: null })
    // They leave with the look, however it is taken away.
    expect(applyLook(raw, null, true).layers).toEqual(own.layers)
    expect(resetQuickFixGroup(raw, 'look').layers).toEqual(own.layers)
    // The mark is saved.
    const loaded = quickFixStateFromApi(quickFixStateToPayload(raw))!
    expect(applyLook(loaded, null, true).layers).toEqual(own.layers)
  })

  it('gives each photo grain of its own, which stays', () => {
    const grainy = look({ grain: { amount: 0.2, size: 'fine' } })
    const seedOf = (state: QuickFixState) =>
      (state.look?.adjustments.grain as { seed: number }).seed
    const [a, b] = [applyLook(photo(), grainy, false), applyLook(photo(), grainy, false)]
    expect(seedOf(a)).not.toBe(seedOf(b))
    expect(seedOf(withFraming(a, b))).toBe(seedOf(b))
    expect(areQuickFixStatesEqual(withFraming(a, b), b)).toBe(true)
    expect(seedOf(copyGroups(a, b, new Set(['look'])))).toBe(seedOf(b))
  })

  it('is saved and read, also in the order of the server', () => {
    const state = applyLook(photo(), BUILT_IN_LOOKS[0], false)
    const payload = quickFixStateToPayload(state)
    expect(areQuickFixStatesEqual(quickFixStateFromApi(payload), state)).toBe(true)
    const reversed = (value: unknown): unknown =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(
            [...Object.entries(value).reverse(), ['later', null]].map(([key, entry]) => [
              key as string,
              reversed(entry),
            ])
          )
        : value
    const answered = quickFixStateFromApi({ look: reversed(payload.look) })
    expect(areQuickFixStatesEqual(answered, state)).toBe(true)
    // Photos from before have none.
    expect(quickFixStateFromApi({ color: { temperature: 1 } })?.look).toBeNull()
    expect(quickFixStateToPayload(photo())).toBeNull()
  })

  it('goes along when edits are copied, and is hidden in the original', () => {
    const source = applyLook(photo(), warm, false)
    expect(hasLook(source)).toBe(true)
    expect(groupsToCopy(source).map(({ group }) => group)).toEqual(['look'])
    expect(copyGroups(source, photo(), new Set(['look'])).look).toEqual(source.look)
    expect(withoutLook(source).look).toBeNull()
  })

  it('only gives other photos the strength when only that was moved', () => {
    const before = applyLook(photo(), warm, false)
    const after = { ...before, look: { ...before.look!, strength: 0.3 } }
    const other = applyLook(photo(), look({ clarity: { amount: 1 } }, 'l2'), false)
    expect(copyChangedGroups(before, after, other).look).toEqual({ ...other.look, strength: 0.3 })
  })
})

describe('a look whose values the photo has already', () => {
  const edited = () =>
    photo((state) => {
      state.exposure.exposure = 0.4
      state.color.temperature = 0.2
      state.detail.clarity = 0.3
      state.detail.denoiseColor = 0.5
      state.grain = { ...state.grain, amount: 0.2 }
      state.crop.rotation = 3
    })
  const all = new Set(['light', 'color', 'detail', 'grain', 'tones', 'lut'])
  const savedFrom = (state: QuickFixState, parts = all) => look(valuesOfParts(state, parts), 'new')

  it('takes them over from the sliders, instead of adding them again', () => {
    const own = edited()
    const saved = savedFrom(own)
    const next = applyLook(own, saved, false)
    expect(next.look).toEqual({ id: 'new', name: 'Evening', strength: 1, ...stepOf(saved) })
    const rest = photo((state) => {
      state.detail.denoiseColor = 0.5
      state.crop.rotation = 3
    })
    expect({ ...next, look: null }).toEqual(rest)
    // Another tap changes nothing, and the picture of the look shows the same.
    expect(applyLook(next, saved, false)).toBe(next)
    expect({ ...previewOf(own, saved), look: null }).toEqual(rest)
  })

  it('knows the grain of the photo again, and keeps its pattern', () => {
    const own = photo((state) => {
      state.grain = { amount: 0.5, size: 'medium', profile: 'bw-classic-400', scale: 1.5, seed: 7 }
    })
    const saved = savedFrom(own)
    expect(saved.adjustments.grain).not.toHaveProperty('seed')
    const next = applyLook(own, saved, false)
    expect(next.grain).toEqual(photo().grain)
    expect(next.look?.adjustments.grain).toEqual({ ...own.grain })
    expect(applyLook(next, saved, false)).toBe(next)
    // Also with a look that has a pattern, and never with other grain.
    const withSeed = look({ grain: { ...own.grain, seed: 9 } })
    expect(applyLook(own, withSeed, false).look?.adjustments.grain).toMatchObject({ seed: 7 })
    const larger = look({ grain: { ...own.grain, scale: 2 } })
    expect(applyLook(own, larger, false).grain).toEqual(own.grain)
    // Simple grain of older photos has no seed, and gets none.
    const old = edited()
    const step = applyLook(old, savedFrom(old), false).look?.adjustments.grain
    expect((step as { seed?: number }).seed).toBeUndefined()
  })

  it('does not take grain that was switched off into a look', () => {
    const own = photo((state) => {
      state.exposure.exposure = 0.4
      state.grain = { amount: 0, size: 'medium', seed: 7 }
    })
    expect(partsOf(own).map(({ key }) => key)).toEqual(['light'])
    const next = applyLook(own, savedFrom(own), false)
    expect(next.exposure).toEqual(photo().exposure)
    expect(next.grain).toEqual(own.grain)
  })

  it('leaves the edits that are not part of the look', () => {
    const own = edited()
    const next = applyLook(own, savedFrom(own, new Set(['color'])), false)
    expect(next.color).toEqual(photo().color)
    expect(next.exposure).toEqual(own.exposure)
    expect(next.detail).toEqual(own.detail)
  })

  it('never does so if a value differs', () => {
    const saved = savedFrom(edited())
    const own = edited()
    own.color.temperature = 0.25
    const next = applyLook(own, saved, false)
    expect({ ...next, look: null }).toEqual(own)
    // A look with a profile only fits a RAW photo that has it.
    const profiled = { ...saved, adjustments: { ...saved.adjustments, profile: 'velvia' } }
    expect(applyLook(edited(), profiled, true).exposure).toEqual(own.exposure)
    expect(applyLook(edited(), profiled, false).exposure).toEqual(photo().exposure)
  })

  it('counts the look that the photo has as well', () => {
    const own = applyLook(
      photo((state) => (state.exposure.exposure = 0.4)),
      warm,
      false
    )
    own.look!.strength = 0.5
    const saved = savedFrom(own)
    const next = applyLook(own, saved, false)
    expect(next.exposure).toEqual(photo().exposure)
    expect(next.look).toMatchObject({ id: 'new', strength: 1, ...stepOf(saved) })
    // The same after "Update with this photo".
    const updated = applyLook(own, { ...saved, id: warm.id }, false)
    expect(updated.exposure).toEqual(photo().exposure)
    expect(updated.look?.strength).toBe(1)
  })

  it('takes over the layers of an older look too', () => {
    const own = photo((state) => {
      state.color.temperature = 0.4
      state.layers = quickFixStateFromApi({ layers: [layer('Edge'), layer('Sky')] })!.layers
    })
    const old = look({ color: { temperature: 0.4 }, layers: [layer('Edge')] })
    const next = applyLook(own, old, false)
    expect(next.layers.map(({ name, preset }) => [name, preset])).toEqual([
      ['Edge', 'look'],
      ['Sky', undefined],
    ])
    expect(next.color).toEqual(photo().color)
    const other = look({ color: { temperature: 0.4 }, layers: [layer('Other')] })
    expect(applyLook(own, other, false).color).toEqual(own.color)
  })
})

describe('what a saved look has', () => {
  it('is what was changed, without what belongs to the photo', () => {
    const state = photo((edit) => {
      edit.exposure.exposure = 0.5
      edit.vignette.amount = -0.3
      edit.detail.denoiseColor = 0.5
      edit.crop.rotation = 5
    })
    expect(partsOf(state).map(({ key }) => key)).toEqual(['light', 'vignette'])
    expect(Object.keys(valuesOfParts(state, new Set(['light'])))).toEqual(['exposure'])
    expect(partsOf(photo((edit) => (edit.crop.rotation = 5)))).toEqual([])
    expect(partsOf(photo((edit) => (edit.detail.denoiseColor = 1)))).toEqual([])
  })

  it('has the values of the look of the photo below its own', () => {
    const used = look({
      color: { temperature: 0.4 },
      clarity: { amount: 0.4 },
      lut: { externalId: TABLE, name: 'Film', intensity: 0.8 },
    })
    const state = applyLook(
      photo((edit) => (edit.color.temperature = -0.2)),
      used,
      false
    )
    state.look!.strength = 0.5
    const edits = editsForLook(state)
    expect(edits.color.temperature).toBe(-0.2)
    expect(edits.detail.clarity).toBeCloseTo(0.2)
    expect(edits.lut?.intensity).toBeCloseTo(0.4)
    expect(edits.look).toBeNull()
  })
})

describe('built-in looks', () => {
  it('are in the groups, with ids that stay', () => {
    const groups = LOOK_CATEGORIES.map(({ value }) => value)
    for (const { category } of BUILT_IN_LOOKS) expect(groups).toContain(category)
    expect(new Set(BUILT_IN_LOOKS.map(({ id }) => id)).size).toBe(BUILT_IN_LOOKS.length)
    // Photos have these, so a look may get better values, but not another id.
    expect(BUILT_IN_LOOKS.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['vivid', 'warm', 'faded', 'mono'])
    )
  })

  it('are really black and white in their group', () => {
    for (const { category, adjustments } of BUILT_IN_LOOKS)
      expect(quickFixStateFromApi(adjustments)?.blackWhite.enabled).toBe(category === 'bw')
  })

  it('puts looks without a group where they belong', () => {
    expect(categoryOf(warm)).toBe('color')
    expect(categoryOf(look({ blackWhite: { enabled: true } }))).toBe('bw')
    expect(categoryOf(look({ color: { saturation: -1 } }))).toBe('bw')
    expect(categoryOf({ ...warm, category: 'Travel' })).toBe('Travel')
  })
})
