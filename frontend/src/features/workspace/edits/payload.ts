import {
  blackWhiteFromPayload,
  blackWhiteToPayload,
  colorFromPayload,
  colorGradingFromPayload,
  colorGradingToPayload,
  colorToPayload,
  hslFromPayload,
  hslToPayload,
  pointColorsFromPayload,
  pointColorsToPayload,
  splitToningFromPayload,
  splitToningToPayload,
} from './color'
import { withGrayGrain } from './blackWhite'
import { hasQuickFixAdjustments } from './compare'
import { cropFromPayload, cropToPayload, geometryFromPayload, geometryToPayload } from './crop'
import { createDefaultQuickFixState, DEFAULT_STATE } from './defaults'
import {
  detailFromPayload,
  detailToPayload,
  grainFromPayload,
  grainToPayload,
  vignetteFromPayload,
  vignetteToPayload,
} from './detail'
import {
  calibrationFromPayload,
  developmentOf,
  filmFromPayload,
  filmToPayload,
  profileFromPayload,
} from './develop'
import { lookOf } from './layers'
import {
  curvesFromPayload,
  curvesToPayload,
  exposureFromPayload,
  exposureToPayload,
  levelsFromPayload,
  levelsToPayload,
} from './light'
import { lookFromPayload, lookToPayload, lutFromPayload, lutToPayload } from './looks'
import type { QuickFixState } from './types'
import { sanitizeNumber } from './values'

/** The edits as the server and the renderer know them. Only what was changed is in it. */
export function quickFixStateToPayload(state: QuickFixState): any | null {
  if (!hasQuickFixAdjustments(state)) return null

  const payload: any = {
    ...filmToPayload(state.film),
    ...developmentOf(state),
    ...lutToPayload(state.lut),
    ...lookToPayload(state.look),
    ...cropToPayload(state.crop),
    ...exposureToPayload(state.exposure),
    ...colorToPayload(state.color),
    ...curvesToPayload(state.curves),
    ...levelsToPayload(state.levels),
    ...pointColorsToPayload(state.pointColors),
    ...blackWhiteToPayload(state.blackWhite),
    ...colorGradingToPayload(state.colorGrading),
    ...hslToPayload(state.hsl),
    ...splitToningToPayload(state.splitToning),
    ...detailToPayload(state.detail),
    ...grainToPayload(state.grain),
    ...vignetteToPayload(state.vignette),
    ...geometryToPayload(state.geometry),
  }

  if (state.retouch.length) payload.retouch = state.retouch
  if (state.layers.length) {
    payload.layers = state.layers.map(({ look, ...layer }) => ({
      ...layer,
      adjustments: quickFixStateToPayload({ ...DEFAULT_STATE, ...look }) ?? {},
    }))
  }

  return Object.keys(payload).length ? payload : null
}

/** The edits that the browser renders. The server develops the RAW file before. */
export function renderedPayload(state: QuickFixState): any | null {
  return quickFixStateToPayload({
    ...withGrayGrain(state),
    profile: { id: null },
    calibration: { camera: null, neutral: null },
  })
}

/** Reads saved edits. What is missing or broken in them is as in a photo without edits. */
export function quickFixStateFromApi(payload: unknown): QuickFixState | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as any
  const next = createDefaultQuickFixState()

  if (p.film) next.film = filmFromPayload(p.film)
  next.profile = profileFromPayload(p)
  next.calibration = calibrationFromPayload(p)
  next.lut = lutFromPayload(p.lut)
  next.look = lookFromPayload(p.look)
  if (p.crop) next.crop = cropFromPayload(p.crop)
  if (p.exposure) next.exposure = exposureFromPayload(p.exposure)
  if (p.color) next.color = colorFromPayload(p.color)
  if (p.curves) next.curves = curvesFromPayload(p.curves)
  if (p.levels) next.levels = levelsFromPayload(p.levels)
  if (Array.isArray(p.pointColors)) next.pointColors = pointColorsFromPayload(p.pointColors)
  if (p.blackWhite) next.blackWhite = blackWhiteFromPayload(p.blackWhite)
  if (p.colorGrading) next.colorGrading = colorGradingFromPayload(p.colorGrading)
  if (p.hsl) next.hsl = hslFromPayload(p.hsl)
  if (p.splitToning) next.splitToning = splitToningFromPayload(p.splitToning)
  next.detail = detailFromPayload(p)
  if (p.grain) next.grain = grainFromPayload(p.grain)
  if (p.vignette) next.vignette = vignetteFromPayload(p.vignette)
  next.geometry = geometryFromPayload(p)

  // The server checks both.
  if (Array.isArray(p.retouch)) next.retouch = p.retouch
  if (Array.isArray(p.layers)) {
    next.layers = p.layers.map((layer: any) => ({
      id: layer.id,
      name: layer.name ?? '',
      enabled: layer.enabled ?? true,
      opacity: sanitizeNumber(layer.opacity, 1),
      look: lookOf(quickFixStateFromApi(layer.adjustments) ?? createDefaultQuickFixState()),
      mask: layer.mask ?? [],
      ...(typeof layer.preset === 'string' && { preset: layer.preset }),
    }))
  }

  return next
}
