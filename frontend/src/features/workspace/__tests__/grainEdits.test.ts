import { describe, expect, it } from 'vitest'
import { FILM_GRAIN_DEFAULTS, grainOfLook, type QuickFixGrainState } from '../edits/detail'
import { isBlackWhite } from '../edits/blackWhite'
import { changedTool } from '../edits/copy'
import { renderedPayload } from '../edits/payload'
import { atStrength } from '../lookStrength'
import {
  copyChangedGroups,
  copyGroups,
  createDefaultQuickFixState,
  grainEqual,
  isQuickFixGroupDefault,
  quickFixStateFromApi,
  quickFixStateToPayload,
  withFraming,
} from '../quickFixState'

const photo = (grain?: QuickFixGrainState) => ({
  ...createDefaultQuickFixState(),
  ...(grain && { grain }),
})
const FILM: QuickFixGrainState = {
  amount: 0.4,
  size: 'medium',
  profile: 'neg-portrait-400',
  scale: 1.5,
  roughness: 0.2,
  format: 'large',
  color: 0.1,
  shadows: 0.5,
  midtones: 0.9,
  highlights: 0,
  seed: 7,
}

describe('grain in the edits', () => {
  it('leaves the simple grain of older photos exactly as it is', () => {
    const saved = { grain: { amount: 0.3, size: 'coarse' } }
    const state = quickFixStateFromApi(saved)!
    expect(quickFixStateToPayload(state)).toEqual(saved)
    // Also in another photo: without a seed, it looks as it always did.
    expect(withFraming(state, photo(FILM)).grain).toEqual(saved.grain)
  })

  it('keeps all values of a film, and drops what it does not know', () => {
    const state = quickFixStateFromApi({ grain: { ...FILM, photo: { width: 9 }, scale: null } })!
    const { scale: _scale, ...rest } = FILM
    expect(state.grain).toEqual(rest)
    expect(quickFixStateToPayload(photo(FILM))).toEqual({ grain: FILM })
  })

  it('takes a missing value for the standard of the film', () => {
    const film = { amount: 0.4, size: 'medium', profile: 'bw-fine-50', seed: 1 } as const
    const more = { ...film, ...FILM_GRAIN_DEFAULTS }
    expect(grainEqual(film, more)).toBe(true)
    expect(grainEqual(film, { ...more, format: 'large' })).toBe(false)
    expect(grainEqual(film, { ...more, color: 0.5 })).toBe(false)
  })

  it('gives each photo a pattern of its own, which it keeps', () => {
    const source = photo(FILM)
    const groups = new Set(['grain'] as const)
    const other = photo({ amount: 0.1, size: 'fine', seed: 99 })
    const copies = [
      withFraming(source, other),
      copyGroups(source, other, groups),
      copyChangedGroups(photo(), source, other),
    ]
    for (const { grain } of copies) expect(grain).toEqual({ ...FILM, seed: 99 })
    const fresh = [1, 2, 3].map(() => copyGroups(source, photo(), groups).grain.seed)
    expect(new Set([7, ...fresh]).size).toBe(4)
  })

  it('does not touch the grain of another photo if something else changed', () => {
    const before = photo(FILM)
    const after = { ...before, exposure: { ...before.exposure, exposure: 1 } }
    const target = photo({ amount: 0.2, size: 'coarse' })
    expect(copyChangedGroups(before, after, target).grain).toEqual(target.grain)
  })

  it('counts grain that was switched off as a change, as it hides that of a look', () => {
    const off = photo({ amount: 0, size: 'medium', seed: 3 })
    expect(isQuickFixGroupDefault(off, 'grain')).toBe(false)
    expect(quickFixStateToPayload(off)).toEqual({ grain: off.grain })
    expect(quickFixStateToPayload(photo())).toBeNull()
  })

  it('finds the grain of a look, but only if there is any', () => {
    const look = { id: 'l1', name: 'Evening', strength: 0.5, adjustments: { grain: FILM } }
    expect(grainOfLook({ look })).toEqual({ name: 'Evening', grain: FILM })
    expect(grainOfLook({ look: { ...look, strength: 0 } })).toBeNull()
    expect(grainOfLook({ look: { ...look, adjustments: {} } })).toBeNull()
    expect(grainOfLook(photo())).toBeNull()
  })

  it('makes a weaker look weaker, and not its grain larger or its pattern another one', () => {
    expect(atStrength(photo(FILM), 0.5).grain).toEqual({ ...FILM, amount: 0.2 })
  })
})

describe('grain of a film in a photo without colors', () => {
  const plain = photo(FILM)
  const look = (adjustments: object, strength = 1) => ({
    ...plain,
    look: { id: 'l', name: '', strength, adjustments: { ...adjustments } },
  })
  const gray = { color: { saturation: -1 } }
  const film = { ...createDefaultQuickFixState().film!, kind: 'bw', saturation: 1 } as never
  it.each([
    ['a color photo', plain, false],
    ['saturation', { ...plain, color: { ...plain.color, saturation: -1 } }, true],
    ['the mixer', { ...plain, blackWhite: { ...plain.blackWhite, enabled: true } }, true],
    ['a look', look(gray), true],
    ['a weak look', look(gray, 0.5), false],
    ['a camera profile', { ...plain, profile: { id: 'fujifilm-acros-ye' } }, true],
    ['a color profile', { ...plain, profile: { id: 'fujifilm-velvia' } }, false],
    ['film', { ...plain, film }, true],
  ])('is gray: %s', (_name, state, expected) => {
    expect(isBlackWhite(state)).toBe(expected)
    expect(renderedPayload(state).grain.color).toBe(expected ? 0 : FILM.color)
    // It is only drawn like that, so that the color can come back.
    expect(quickFixStateToPayload(state).grain).toEqual(FILM)
  })

  it('counts for the grain of a look as well, but not for the simple one', () => {
    const state = { ...look({ ...gray, grain: FILM }), grain: photo().grain }
    expect(renderedPayload(state).look.adjustments.grain.color).toBe(0)
    const simple = { amount: 0.3, size: 'coarse' } as const
    expect(renderedPayload({ ...look(gray), grain: simple }).grain).toEqual(simple)
  })
})

it('names the tool of a step to undo, if it was only one', () => {
  const [before, after] = [photo(), photo(FILM)]
  expect(changedTool(before, after)).toBe('Grain')
  const color = { ...after.color, saturation: 0.2 }
  expect(changedTool(before, { ...after, color })).toBeNull()
})
