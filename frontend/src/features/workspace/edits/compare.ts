import { colorEqual, hslEqual, splitToningEqual } from './color'
import { cropEqual, geometryEqual } from './crop'
import { cloneQuickFixState, createDefaultQuickFixState, DEFAULT_STATE } from './defaults'
import { detailEqual, grainEqual, vignetteEqual } from './detail'
import { curvesEqual, exposureEqual } from './light'
import type { QuickFixGroupKey, QuickFixState } from './types'
import { lookEqual, withoutStep } from './looks'
import { deepEqual } from './values'

/** Whether edits are the same, and whether there are any. */

export function areQuickFixStatesEqual(
  a: QuickFixState | null | undefined,
  b: QuickFixState | null | undefined
): boolean {
  if (!a && !b) return true
  if (!a || !b) return false
  return (
    deepEqual(a.film, b.film) &&
    deepEqual(a.profile, b.profile) &&
    deepEqual(a.calibration, b.calibration) &&
    deepEqual(a.lut, b.lut) &&
    lookEqual(a.look, b.look) &&
    cropEqual(a.crop, b.crop) &&
    exposureEqual(a.exposure, b.exposure) &&
    colorEqual(a.color, b.color) &&
    detailEqual(a.detail, b.detail) &&
    grainEqual(a.grain, b.grain) &&
    geometryEqual(a.geometry, b.geometry) &&
    curvesEqual(a.curves, b.curves) &&
    hslEqual(a.hsl, b.hsl) &&
    splitToningEqual(a.splitToning, b.splitToning) &&
    vignetteEqual(a.vignette, b.vignette) &&
    deepEqual(a.levels, b.levels) &&
    deepEqual(a.pointColors, b.pointColors) &&
    deepEqual(a.blackWhite, b.blackWhite) &&
    deepEqual(a.colorGrading, b.colorGrading) &&
    deepEqual(a.retouch, b.retouch) &&
    deepEqual(a.layers, b.layers)
  )
}

/** `next` with the very objects of `before` where nothing changed, so that only the rest is drawn. */
export function keepSame(before: QuickFixState, next: QuickFixState): QuickFixState {
  const same = Object.entries(next).map(([group, value]) => {
    const old = before[group as keyof QuickFixState]
    return [group, deepEqual(old, value) ? old : value]
  })
  return Object.fromEntries(same) as QuickFixState
}

export function isQuickFixGroupDefault(state: QuickFixState, group: QuickFixGroupKey): boolean {
  switch (group) {
    case 'film':
      return !state.film
    case 'profile':
      return state.profile.id === null && !state.profile.own
    case 'calibration':
      return !state.calibration.camera && !state.calibration.neutral
    case 'lut':
      return !state.lut
    case 'look':
      return !state.look
    case 'crop':
      return cropEqual(state.crop, DEFAULT_STATE.crop)
    case 'exposure':
      return exposureEqual(state.exposure, DEFAULT_STATE.exposure)
    case 'color':
      return colorEqual(state.color, DEFAULT_STATE.color)
    case 'detail':
      return detailEqual(state.detail, DEFAULT_STATE.detail)
    case 'grain':
      return grainEqual(state.grain, DEFAULT_STATE.grain)
    case 'geometry':
      return geometryEqual(state.geometry, DEFAULT_STATE.geometry)
    case 'curves':
      return curvesEqual(state.curves, DEFAULT_STATE.curves)
    case 'hsl':
      return hslEqual(state.hsl, DEFAULT_STATE.hsl)
    case 'splitToning':
      return splitToningEqual(state.splitToning, DEFAULT_STATE.splitToning)
    case 'vignette':
      return vignetteEqual(state.vignette, DEFAULT_STATE.vignette)
    case 'pointColors':
      return !state.pointColors.length
    case 'levels':
    case 'blackWhite':
    case 'colorGrading':
      return deepEqual(state[group], DEFAULT_STATE[group])
    case 'retouch':
      return !state.retouch.length
    case 'layers':
      return !state.layers.length
    default:
      return true
  }
}

export function hasQuickFixAdjustments(state: QuickFixState | null | undefined): boolean {
  if (!state) return false
  return (
    !isQuickFixGroupDefault(state, 'film') ||
    !isQuickFixGroupDefault(state, 'profile') ||
    !isQuickFixGroupDefault(state, 'calibration') ||
    !isQuickFixGroupDefault(state, 'lut') ||
    !isQuickFixGroupDefault(state, 'look') ||
    !isQuickFixGroupDefault(state, 'crop') ||
    !isQuickFixGroupDefault(state, 'exposure') ||
    !isQuickFixGroupDefault(state, 'color') ||
    !isQuickFixGroupDefault(state, 'curves') ||
    !isQuickFixGroupDefault(state, 'hsl') ||
    !isQuickFixGroupDefault(state, 'splitToning') ||
    !isQuickFixGroupDefault(state, 'levels') ||
    !isQuickFixGroupDefault(state, 'pointColors') ||
    !isQuickFixGroupDefault(state, 'blackWhite') ||
    !isQuickFixGroupDefault(state, 'colorGrading') ||
    !isQuickFixGroupDefault(state, 'detail') ||
    !isQuickFixGroupDefault(state, 'grain') ||
    !isQuickFixGroupDefault(state, 'vignette') ||
    !isQuickFixGroupDefault(state, 'geometry') ||
    !isQuickFixGroupDefault(state, 'retouch') ||
    !isQuickFixGroupDefault(state, 'layers')
  )
}

export function resetQuickFixGroup(state: QuickFixState, group: QuickFixGroupKey): QuickFixState {
  if (group === 'look') return withoutStep(cloneQuickFixState(state))
  const next = { ...cloneQuickFixState(state), [group]: createDefaultQuickFixState()[group] }
  if (group === 'blackWhite') {
    // The user chose black and white, so only the mix goes (EDIT-15).
    const { enabled, aside } = cloneQuickFixState(state).blackWhite
    next.blackWhite = { ...next.blackWhite, enabled, ...(aside && { aside }) }
  }
  return next
}
