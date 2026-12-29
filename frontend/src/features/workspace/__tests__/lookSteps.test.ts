import { describe, expect, it } from 'vitest'
import { BUILT_IN_LOOKS, isBuiltInName } from '../builtInLooks'
import develop from '../../../locales/de/develop'
import {
  applyLook,
  categoryOf,
  isBlackAndWhite,
  canMix,
  mixesDetails,
  onlySetsProfile,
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
  describeChange,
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

  it('keeps preview layers stable and counts all layers before leaving painted ones out', () => {
    const saved = look({ layers: [layer('Haze'), layer('Glow')] })
    const painted = layer('Brush', { mask: [{ type: 'brush', strokes: [] }] })
    const effect = layer('Warm', { opacity: 0.3 })
    const own = quickFixStateFromApi({ layers: [effect, painted] })!
    const result = previewOf(own, saved)
    expect(result.layers.map(({ name }) => name)).toEqual(['Haze', 'Glow', 'Warm'])
    expect(previewOf(own, saved)).toEqual(result)
    expect(previewOf(result, null).layers).toEqual([own.layers[0]])
    expect(own.layers).toHaveLength(2)
    const full = quickFixStateFromApi({
      layers: Array.from({ length: 16 }, (_, id) => ({ ...painted, id: String(id) })),
    })!
    expect(previewOf(full, saved).layers).toEqual([])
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
  const savedFrom = (state: QuickFixState, parts = all) =>
    look(valuesOfParts(state, parts).adjustments, 'new')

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

  it('does not bring the grain of the look back that the photo has switched off', () => {
    const grain = { amount: 0.4, size: 'medium', profile: 'bw-classic-400', seed: 3 }
    const adjustments = { grain, vignette: { amount: 0.2 } }
    const own = photo((state) => {
      state.look = { id: 'l', name: 'Film', strength: 1, adjustments }
      state.grain = { amount: 0, size: 'medium', seed: 7 }
    })
    const parts = new Set(['grain', 'vignette'])
    expect(partsOf(own).map(({ key }) => key)).toEqual(['vignette'])
    const saved = valuesOfParts(own, parts)
    expect(saved.adjustments).toEqual({})
    expect(Object.keys(saved.over!.adjustments)).toEqual(['vignette'])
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

  it('only counts the part of a look over another one that came from the sliders', () => {
    const own = applyLook(
      photo((state) => (state.exposure.exposure = 0.4)),
      warm,
      false
    )
    own.look!.strength = 0.5
    const { adjustments, over } = valuesOfParts(own, all)
    expect(adjustments).toEqual(quickFixStateToPayload(photo((s) => (s.exposure.exposure = 0.4))))
    expect(over).toMatchObject({ id: 'l1', strength: 0.5, adjustments: { color: {} } })
    // The server answers with both in one.
    const lut = { externalId: TABLE, name: 'Evening', intensity: 1 }
    const saved = { ...look({ ...adjustments, lut }, 'new'), own: adjustments }
    const next = applyLook(own, saved, false)
    expect(next.exposure).toEqual(photo().exposure)
    expect(next.look).toMatchObject({ id: 'new', strength: 1, ...stepOf(saved) })
    // The same after "Update with this photo", and if the photo has no look any more.
    const updated = applyLook(own, { ...saved, id: warm.id }, false)
    expect(updated.exposure).toEqual(photo().exposure)
    expect(updated.look?.strength).toBe(1)
    expect(applyLook({ ...own, look: null }, saved, false).exposure).toEqual(photo().exposure)
    // Nothing came from the sliders, so they stay.
    expect(applyLook(own, { ...saved, own: {} }, false).exposure).toEqual(own.exposure)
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
    expect(Object.keys(valuesOfParts(state, new Set(['light'])).adjustments)).toEqual(['exposure'])
    expect(partsOf(photo((edit) => (edit.crop.rotation = 5)))).toEqual([])
    expect(partsOf(photo((edit) => (edit.detail.denoiseColor = 1)))).toEqual([])
  })

  it('is what was changed and the look over it, each with the chosen parts', () => {
    const used = look({
      color: { temperature: 0.4 },
      clarity: { amount: 0.4 },
      blackWhite: { enabled: true },
      lut: { externalId: TABLE, name: 'Film', intensity: 0.8 },
    })
    const state = applyLook(
      photo((edit) => (edit.color.temperature = -0.2)),
      used,
      false
    )
    state.look!.strength = 0.5
    expect(isBlackAndWhite(state)).toBe(true)
    expect(partsOf(state).map(({ key }) => key)).toEqual(['color', 'blackWhite', 'lut', 'detail'])
    const { adjustments, over } = valuesOfParts(state, new Set(['color', 'lut']))
    expect(Object.keys(adjustments)).toEqual(['color'])
    expect(over?.strength).toBe(0.5)
    expect(Object.keys(over!.adjustments).sort()).toEqual(['color', 'lut'])
    // Only clarity and sharpness cannot be put together exactly.
    expect(mixesDetails(state, new Set(['color', 'lut']))).toBe(false)
    expect(mixesDetails(state, new Set(['color', 'detail']))).toBe(true)
    const alone = applyLook(photo(), used, false)
    expect(mixesDetails(alone, new Set(['color', 'detail']))).toBe(false)
    // A look without strength does not count.
    state.look!.strength = 0
    expect(partsOf(state).map(({ key }) => key)).toEqual(['color'])
    expect(valuesOfParts(state, new Set(['color'])).over).toBeUndefined()
  })
})

describe('the camera profile of a look', () => {
  it('is all that some looks have, which then change nothing but RAW photos', () => {
    const only = look({ profile: 'velvia' })
    const before = applyLook(photo(), warm, false)
    expect(applyLook(before, only, false)).toBe(before)
    expect(applyLook(photo(), only, true).profile).toEqual({ id: 'velvia' })
    expect(canMix(only)).toBe(false)
    expect(onlySetsProfile(look({ profile: 'velvia', layers: [layer('Sky')] }))).toBe(false)
    expect([canMix(warm), onlySetsProfile(warm)]).toEqual([true, false])
  })

  const profiled = (profile: string, id = profile) =>
    look({ profile, clarity: { amount: 0.1 } }, id)
  const own = () => photo((state) => (state.profile = { id: 'acros' }))

  it('leaves with the look, and the one before it comes back', () => {
    const first = applyLook(own(), profiled('velvia'), true)
    expect(first.profile).toEqual({ id: 'velvia' })
    const saved = quickFixStateFromApi(quickFixStateToPayload(first))!
    expect(applyLook(saved, null, true)).toEqual(own())
    expect(resetQuickFixGroup(saved, 'look')).toEqual(own())
    // Also after a second look with a profile, and with one that has none.
    const second = applyLook(saved, profiled('provia'), true)
    expect(second.profile).toEqual({ id: 'provia' })
    expect(applyLook(second, null, true)).toEqual(own())
    expect(applyLook(second, warm, true).profile).toEqual({ id: 'acros' })
    expect(applyLook(first, profiled('velvia'), true)).toBe(first)
  })

  it('stays if the user chose another one since', () => {
    const chosen = { ...applyLook(own(), profiled('velvia'), true), profile: { id: 'classic' } }
    expect(applyLook(chosen, null, true).profile).toEqual({ id: 'classic' })
    expect(applyLook(chosen, warm, true).profile).toEqual({ id: 'classic' })
  })

  it('brings back that of the other photo after copying', () => {
    const copied = withFraming(applyLook(own(), profiled('velvia'), true), photo())
    expect(copied.profile).toEqual({ id: 'velvia' })
    expect(applyLook(copied, null, true).profile).toEqual({ id: null })
  })
})

describe('the name of a step', () => {
  it('is that of the only tool that changed', () => {
    const before = applyLook(photo(), warm, false)
    const weaker = { ...before, look: { ...before.look!, strength: 0.3 } }
    expect(describeChange(before, weaker)).toBe('Strength of “Evening”')
    expect(
      describeChange(
        photo(),
        photo((state) => (state.exposure.exposure = 1))
      )
    ).toBe('Exposure')
    expect(describeChange(photo(), before)).toBe('Look')
    before.exposure.exposure = 1
    expect(describeChange(photo(), before)).toBe('Quick Fix Adjustment')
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

  it('keep their names for themselves, in each language', () => {
    for (const { name } of BUILT_IN_LOOKS) {
      expect(isBuiltInName(` ${name.toUpperCase()} `), name).toBe(true)
      const german = develop[`${name} ¦ look`] ?? develop[name]
      expect(isBuiltInName(german), german).toBe(true)
    }
    expect(isBuiltInName('Evening')).toBe(false)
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
