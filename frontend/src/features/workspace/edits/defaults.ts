import {
  BLACK_WHITE_DEFAULTS,
  COLOR_DEFAULTS,
  COLOR_GRADING_DEFAULTS,
  HSL_DEFAULTS,
  SPLIT_TONING_DEFAULTS,
} from './color'
import { CROP_DEFAULTS, GEOMETRY_DEFAULTS } from './crop'
import { DETAIL_DEFAULTS, GRAIN_DEFAULTS, VIGNETTE_DEFAULTS } from './detail'
import { CALIBRATION_DEFAULTS, PROFILE_DEFAULTS } from './develop'
import { CURVES_DEFAULTS, EXPOSURE_DEFAULTS, LEVELS_DEFAULTS } from './light'
import type { QuickFixState } from './types'

/** A photo without edits. Shared, so copy it before you change it. */
export const DEFAULT_STATE: QuickFixState = {
  film: null,
  profile: PROFILE_DEFAULTS,
  calibration: CALIBRATION_DEFAULTS,
  crop: CROP_DEFAULTS,
  exposure: EXPOSURE_DEFAULTS,
  color: COLOR_DEFAULTS,
  curves: CURVES_DEFAULTS,
  levels: LEVELS_DEFAULTS,
  hsl: HSL_DEFAULTS,
  pointColors: [],
  blackWhite: BLACK_WHITE_DEFAULTS,
  colorGrading: COLOR_GRADING_DEFAULTS,
  splitToning: SPLIT_TONING_DEFAULTS,
  lut: null,
  look: null,
  detail: DETAIL_DEFAULTS,
  grain: GRAIN_DEFAULTS,
  vignette: VIGNETTE_DEFAULTS,
  geometry: GEOMETRY_DEFAULTS,
  retouch: [],
  layers: [],
}

// Reading a photo creates one independent state per layer from the same defaults.
const defaultJson = JSON.stringify(DEFAULT_STATE)

export function createDefaultQuickFixState(): QuickFixState {
  return JSON.parse(defaultJson)
}

export function cloneQuickFixState(state: QuickFixState): QuickFixState {
  return JSON.parse(JSON.stringify(state))
}
