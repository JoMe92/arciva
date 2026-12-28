import { describe, expect, it } from 'vitest'
import { grayProfileName, isGrayProfile } from '../components/grayProfiles'
import { BUILT_IN_LOOKS } from '../builtInLooks'
import { applyLook, grayLookOf, lookTints } from '../lookSteps'
import {
  areQuickFixStatesEqual,
  colorsChangeGrays,
  copyChangedGroups,
  copyGroups,
  createDefaultQuickFixState,
  NEW_POINT_COLOR,
  quickFixStateFromApi,
  quickFixStateToPayload,
  resetQuickFixGroup,
  showInBlackWhite,
} from '../quickFixState'

const plain = createDefaultQuickFixState()

function colored() {
  const state = createDefaultQuickFixState()
  state.color = { temperature: 0.2, tint: 0, saturation: -1, vibrance: 0.3 }
  state.hsl.blue = { hue: 0, saturation: 0.5, luminance: -0.2 }
  state.pointColors = [{ ...NEW_POINT_COLOR, hue: 20, saturation: 0.5, luminance: 0.5 }]
  state.blackWhite.blue = -0.4
  return state
}

describe('color or black and white', () => {
  it('sets aside what would change the grays, and loses nothing', () => {
    const gray = showInBlackWhite(colored(), true)
    expect(gray.color).toEqual({ temperature: 0.2, tint: 0, saturation: 0, vibrance: 0 })
    expect(gray.hsl).toEqual(plain.hsl)
    expect(gray.pointColors).toEqual([])
    expect(gray.blackWhite).toMatchObject({ enabled: true, blue: -0.4 })
    expect(colorsChangeGrays(gray)).toBe(false)
    expect(showInBlackWhite(gray, false)).toEqual(colored())
    // Once more changes nothing.
    expect(showInBlackWhite(gray, true)).toEqual(gray)
  })

  it('adds nothing to a photo without such edits', () => {
    expect(quickFixStateToPayload(showInBlackWhite(plain, true))).toEqual({
      blackWhite: { ...plain.blackWhite, enabled: true },
    })
    expect(showInBlackWhite(showInBlackWhite(plain, true), false)).toEqual(plain)
  })

  it('is saved and read, also on a layer', () => {
    const state = showInBlackWhite(colored(), true)
    const { exposure, color, levels, curves, hsl, pointColors } = state
    const { blackWhite, colorGrading, splitToning, detail } = state
    const look = {
      ...{ exposure, color, levels, curves, hsl },
      ...{ pointColors, blackWhite, colorGrading, splitToning, detail },
    }
    state.layers = [{ id: 'a', name: '', enabled: true, opacity: 1, look, mask: [] }]
    const read = quickFixStateFromApi(JSON.parse(JSON.stringify(quickFixStateToPayload(state))))!
    expect(areQuickFixStatesEqual({ ...read, hsl: state.hsl }, state)).toBe(true)
    expect(showInBlackWhite(read, false).pointColors).toEqual(colored().pointColors)
    expect(read.layers[0].look.blackWhite.aside?.saturation).toBe(-1)
  })

  it('leaves photos that have both as they are, and says so', () => {
    const both = colored()
    both.blackWhite.enabled = true
    const read = quickFixStateFromApi(quickFixStateToPayload(both))!
    expect(read.color.saturation).toBe(-1)
    expect(colorsChangeGrays(read)).toBe(true)
  })

  it('stays in black and white when the mix is reset, and keeps the colors (EDIT-15)', () => {
    const reset = resetQuickFixGroup(showInBlackWhite(colored(), true), 'blackWhite')
    expect(reset.blackWhite).toMatchObject({ enabled: true, blue: 0 })
    expect(showInBlackWhite(reset, false).color).toEqual(colored().color)
  })

  it('keeps toning and grading apart, in both directions', () => {
    const graded = colored()
    graded.colorGrading.shadows = { hue: 200, saturation: 0.3, luminance: 0 }
    const gray = showInBlackWhite(graded, true)
    expect(gray.colorGrading).toEqual(plain.colorGrading)
    gray.colorGrading = { ...gray.colorGrading, global: { hue: 40, saturation: 0.5, luminance: 0 } }
    gray.splitToning = { ...gray.splitToning, shadowSat: 0.2 }
    const saved = quickFixStateFromApi(JSON.parse(JSON.stringify(quickFixStateToPayload(gray))))!
    const back = showInBlackWhite(saved, false)
    expect(back.colorGrading).toEqual(graded.colorGrading)
    expect(back.splitToning).toEqual(plain.splitToning)
    const read = quickFixStateFromApi(JSON.parse(JSON.stringify(quickFixStateToPayload(back))))!
    const again = showInBlackWhite(read, true)
    expect(again.colorGrading).toEqual(gray.colorGrading)
    expect(again.splitToning).toEqual(gray.splitToning)
  })

  it('leaves the toning where it is when only the colors are set aside', () => {
    const both = colored()
    both.blackWhite.enabled = true
    both.colorGrading.global = { hue: 40, saturation: 0.5, luminance: 0 }
    expect(showInBlackWhite(both, true).colorGrading).toEqual(both.colorGrading)
  })

  it('switches other photos without giving them the colors of the open one', () => {
    const other = createDefaultQuickFixState()
    other.color = { temperature: -0.5, tint: 0, saturation: 0.4, vibrance: 0 }
    const before = colored()
    const gray = copyChangedGroups(before, showInBlackWhite(before, true), other)
    expect(gray.color).toMatchObject({ temperature: -0.5, saturation: 0 })
    expect(gray.blackWhite.enabled).toBe(true)
    expect(showInBlackWhite(gray, false).color).toEqual(other.color)
    const back = copyChangedGroups(showInBlackWhite(before, true), before, gray)
    expect(back.color).toEqual(other.color)
    expect(back.pointColors).toEqual([])
  })

  it('changes the mix of several photos that have both, and nothing else', () => {
    const both = colored()
    both.blackWhite.enabled = true
    const other = createDefaultQuickFixState()
    other.color.saturation = 0.4
    other.blackWhite.enabled = true
    const mixed = { ...both, blackWhite: { ...both.blackWhite, red: 0.5 } }
    const next = copyChangedGroups(both, mixed, other)
    expect(next.color).toEqual(other.color)
    expect(next.blackWhite.red).toBe(0.5)
    const aside = copyChangedGroups(both, showInBlackWhite(both, true), other)
    expect(aside.color.saturation).toBe(0)
    expect(aside.blackWhite.aside?.saturation).toBe(0.4)
  })

  it('pastes black and white, and sets the colors of the photo aside', () => {
    const other = createDefaultQuickFixState()
    other.color.vibrance = 0.6
    const next = copyGroups(showInBlackWhite(colored(), true), other, new Set(['blackWhite']))
    expect(next.color.vibrance).toBe(0)
    expect(next.blackWhite).toMatchObject({ enabled: true, blue: -0.4 })
    expect(showInBlackWhite(next, false).color).toEqual(other.color)
  })

  it('knows when a look takes the colors, and leaves the choice of the photo alone', () => {
    const wearing = (id: string) =>
      applyLook(plain, BUILT_IN_LOOKS.find((look) => look.id === id) ?? null, false)
    const mono = wearing('mono')
    expect(mono.blackWhite.enabled).toBe(false)
    expect(grayLookOf(mono)?.name).toBe('Mono')
    expect(lookTints(mono)).toBe(false)
    expect(grayLookOf({ ...mono, look: { ...mono.look!, strength: 0 } })).toBeNull()
    expect([grayLookOf(wearing('sepia'))?.id, lookTints(wearing('sepia'))]).toEqual(['sepia', true])
    expect([grayLookOf(wearing('warm')), lookTints(wearing('warm'))]).toEqual([null, true])
    expect(grayLookOf(plain)).toBeNull()
  })
})

it('knows all camera profiles without colors', () => {
  const [profiles] = Object.values(
    import.meta.glob<{ id: string; name: string; mix?: number[] }[]>(
      '../../../../../native/src/profiles.json',
      {
        import: 'default',
        eager: true,
      }
    )
  )
  for (const { id, mix } of profiles)
    expect([id, isGrayProfile({ id })]).toEqual([id, Boolean(mix)])
  expect(isGrayProfile({ id: null })).toBe(false)
  for (const { id, name, mix } of profiles) if (mix) expect(grayProfileName({ id })).toBe(name)
})
