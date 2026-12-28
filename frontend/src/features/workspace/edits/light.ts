import { deepEqual, eachPart, sanitizeNumber, withNumbers } from './values'

/** Exposure, levels and curves. */

export type QuickFixExposureState = {
  exposure: number
  contrast: number
  highlights: number
  shadows: number
  /** The brightest and the darkest tones. */
  whites: number
  blacks: number
  /** The middle. Black and white stay. */
  brightness: number
}

/** The tones from `black` to `white` are spread from `outBlack` to `outWhite`. */
export type LevelRange = {
  black: number
  white: number
  /** More than 1 makes the middle brighter. */
  gamma: number
  outBlack: number
  outWhite: number
}

export type LevelChannel = 'master' | 'red' | 'green' | 'blue'

export type QuickFixLevelsState = Record<LevelChannel, LevelRange>

export type CurvePoint = { x: number; y: number }

export type QuickFixCurvesState = {
  intensity: number
  master: CurvePoint[]
  red: CurvePoint[]
  green: CurvePoint[]
  blue: CurvePoint[]
  /** Changes the brightness and keeps the color. */
  luminance: CurvePoint[]
}

export const EXPOSURE_DEFAULTS: QuickFixExposureState = {
  exposure: 0,
  contrast: 1,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  brightness: 0,
}

const DEFAULT_LEVELS: LevelRange = { black: 0, white: 1, gamma: 1, outBlack: 0, outWhite: 1 }

export const LEVELS_DEFAULTS: QuickFixLevelsState = {
  master: { ...DEFAULT_LEVELS },
  red: { ...DEFAULT_LEVELS },
  green: { ...DEFAULT_LEVELS },
  blue: { ...DEFAULT_LEVELS },
}

const DEFAULT_CURVE = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
]

export const CURVES_DEFAULTS: QuickFixCurvesState = {
  intensity: 1,
  master: [...DEFAULT_CURVE],
  red: [...DEFAULT_CURVE],
  green: [...DEFAULT_CURVE],
  blue: [...DEFAULT_CURVE],
  luminance: [...DEFAULT_CURVE],
}

export const exposureEqual = (a: QuickFixExposureState, b: QuickFixExposureState) =>
  Math.abs(a.exposure - b.exposure) < 1e-3 &&
  Math.abs(a.contrast - b.contrast) < 1e-3 &&
  Math.abs(a.highlights - b.highlights) < 1e-3 &&
  Math.abs(a.shadows - b.shadows) < 1e-3 &&
  Math.abs(a.whites - b.whites) < 1e-3 &&
  Math.abs(a.blacks - b.blacks) < 1e-3 &&
  Math.abs(a.brightness - b.brightness) < 1e-3

export const curvesEqual = (a: QuickFixCurvesState, b: QuickFixCurvesState) =>
  JSON.stringify(a) === JSON.stringify(b)

export const exposureToPayload = (state: QuickFixExposureState) =>
  exposureEqual(state, EXPOSURE_DEFAULTS) ? {} : { exposure: { ...state } }

export function exposureFromPayload(payload: unknown): QuickFixExposureState {
  const data = (payload ?? {}) as any
  const defaults = EXPOSURE_DEFAULTS
  return {
    exposure: sanitizeNumber(data.exposure, defaults.exposure),
    contrast: sanitizeNumber(data.contrast, defaults.contrast),
    highlights: sanitizeNumber(data.highlights, defaults.highlights),
    shadows: sanitizeNumber(data.shadows, defaults.shadows),
    whites: sanitizeNumber(data.whites, defaults.whites),
    blacks: sanitizeNumber(data.blacks, defaults.blacks),
    brightness: sanitizeNumber(data.brightness, defaults.brightness),
  }
}

export const levelsToPayload = (state: QuickFixLevelsState) =>
  deepEqual(state, LEVELS_DEFAULTS) ? {} : { levels: { ...state } }

export const levelsFromPayload = (payload: any): QuickFixLevelsState =>
  eachPart(LEVELS_DEFAULTS, (range, channel) => withNumbers(payload[channel], range))

export function curvesToPayload(state: QuickFixCurvesState) {
  if (curvesEqual(state, CURVES_DEFAULTS)) return {}
  return {
    curves: {
      intensity: state.intensity,
      master: { points: state.master },
      red: { points: state.red },
      green: { points: state.green },
      blue: { points: state.blue },
      // The renderer calculates this one for every pixel, even if it changes nothing.
      ...(!deepEqual(state.luminance, CURVES_DEFAULTS.luminance) && {
        luminance: { points: state.luminance },
      }),
    },
  }
}

export function curvesFromPayload(payload: any): QuickFixCurvesState {
  const points = (channel: Exclude<keyof QuickFixCurvesState, 'intensity'>): CurvePoint[] =>
    Array.isArray(payload[channel]?.points)
      ? payload[channel].points.map((point: any) => ({ x: Number(point.x), y: Number(point.y) }))
      : CURVES_DEFAULTS[channel].map((point) => ({ ...point }))
  return {
    intensity:
      typeof payload.intensity === 'number' ? payload.intensity : CURVES_DEFAULTS.intensity,
    master: points('master'),
    red: points('red'),
    green: points('green'),
    blue: points('blue'),
    luminance: points('luminance'),
  }
}
