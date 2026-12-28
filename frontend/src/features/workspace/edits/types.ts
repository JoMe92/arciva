import type { FilmState } from '../film/types'
import type { Layer, RetouchStep } from '../layers/types'
import type {
  PointColor,
  QuickFixBlackWhiteState,
  QuickFixColorGradingState,
  QuickFixColorState,
  QuickFixHslState,
  QuickFixSplitToningState,
} from './color'
import type { QuickFixCropState, QuickFixGeometryState } from './crop'
import type { QuickFixDetailState, QuickFixGrainState, QuickFixVignetteState } from './detail'
import type { QuickFixCalibrationState, QuickFixProfileState } from './develop'
import type { QuickFixCurvesState, QuickFixExposureState, QuickFixLevelsState } from './light'
import type { QuickFixLookState, QuickFixLutState } from './looks'

/** All edits of a photo. The parts are described in the modules of their topic. */
export type QuickFixState = {
  /** Develops a scan of film, before all other edits. Null for other photos. */
  film: FilmState | null
  profile: QuickFixProfileState
  calibration: QuickFixCalibrationState
  crop: QuickFixCropState
  exposure: QuickFixExposureState
  color: QuickFixColorState
  levels: QuickFixLevelsState
  curves: QuickFixCurvesState
  hsl: QuickFixHslState
  pointColors: PointColor[]
  blackWhite: QuickFixBlackWhiteState
  colorGrading: QuickFixColorGradingState
  splitToning: QuickFixSplitToningState
  lut: QuickFixLutState | null
  /** A step between the light and color above and the layers. */
  look: QuickFixLookState | null
  detail: QuickFixDetailState
  grain: QuickFixGrainState
  vignette: QuickFixVignetteState
  geometry: QuickFixGeometryState
  /** Repairs of single places, before everything else. */
  retouch: RetouchStep[]
  /** Adjustments of parts of the photo, the lowest layer first. */
  layers: Layer[]
}

export type QuickFixGroupKey = keyof QuickFixState
