import { deepEqual, eachPart, sanitizeBoolean, sanitizeNumber, withNumbers } from './values'

/** Color, HSL, point colors, black and white, grading and split toning. */

export type QuickFixColorState = {
  temperature: number
  tint: number
  saturation: number
  /** Saturation that changes pale colors more than strong ones. */
  vibrance: number
}

export type HslRange = { hue: number; saturation: number; luminance: number }

export type QuickFixHslState = {
  red: HslRange
  orange: HslRange
  yellow: HslRange
  green: HslRange
  aqua: HslRange
  blue: HslRange
  purple: HslRange
  magenta: HslRange
}

/** Changes the colors that are similar to one from the photo. */
export type PointColor = {
  hue: number
  saturation: number
  luminance: number
  /** How different colors may be, from 0 to 1. */
  range: number
  hueShift: number
  saturationShift: number
  luminanceShift: number
  /** How much similar colors become the chosen one. */
  uniformity: number
}

/** Edits that only make sense in a photo with colors. */
export type ColorsOnly = Pick<QuickFixColorState, 'saturation' | 'vibrance'> & {
  hsl: QuickFixHslState
  pointColors: PointColor[]
}

/** The wheels act on both sides, but each side has its own. */
export type Toning = {
  colorGrading: QuickFixColorGradingState
  splitToning: QuickFixSplitToningState
}

/** Shades of gray, in which every color can be darker (-1) or brighter (1). */
export type QuickFixBlackWhiteState = {
  enabled: boolean
  /** What the other side has waits here: its colors and its toning. See `colorOrGray.ts`. */
  aside?: ColorsOnly & Partial<Toning>
} & Record<keyof QuickFixHslState, number>

export type GradingWheel = { hue: number; saturation: number; luminance: number }

export type GradingPart = 'shadows' | 'midtones' | 'highlights' | 'global'

export type QuickFixColorGradingState = Record<GradingPart, GradingWheel> & {
  /** How much the parts overlap, from 0 to 1. */
  blending: number
  balance: number
}

export type QuickFixSplitToningState = {
  shadowHue: number
  shadowSat: number
  highlightHue: number
  highlightSat: number
  balance: number
}

export const COLOR_DEFAULTS: QuickFixColorState = {
  temperature: 0,
  tint: 0,
  saturation: 0,
  vibrance: 0,
}

const DEFAULT_HSL_RANGE: HslRange = { hue: 0, saturation: 0, luminance: 0 }

export const HSL_DEFAULTS: QuickFixHslState = {
  red: { ...DEFAULT_HSL_RANGE },
  orange: { ...DEFAULT_HSL_RANGE },
  yellow: { ...DEFAULT_HSL_RANGE },
  green: { ...DEFAULT_HSL_RANGE },
  aqua: { ...DEFAULT_HSL_RANGE },
  blue: { ...DEFAULT_HSL_RANGE },
  purple: { ...DEFAULT_HSL_RANGE },
  magenta: { ...DEFAULT_HSL_RANGE },
}

export const BLACK_WHITE_DEFAULTS: QuickFixBlackWhiteState = {
  enabled: false,
  red: 0,
  orange: 0,
  yellow: 0,
  green: 0,
  aqua: 0,
  blue: 0,
  purple: 0,
  magenta: 0,
}

const DEFAULT_WHEEL: GradingWheel = { hue: 0, saturation: 0, luminance: 0 }

export const COLOR_GRADING_DEFAULTS: QuickFixColorGradingState = {
  shadows: { ...DEFAULT_WHEEL },
  midtones: { ...DEFAULT_WHEEL },
  highlights: { ...DEFAULT_WHEEL },
  global: { ...DEFAULT_WHEEL },
  blending: 0.5,
  balance: 0,
}

export const SPLIT_TONING_DEFAULTS: QuickFixSplitToningState = {
  shadowHue: 0,
  shadowSat: 0,
  highlightHue: 0,
  highlightSat: 0,
  balance: 0,
}

export const colorEqual = (a: QuickFixColorState, b: QuickFixColorState) =>
  Math.abs(a.temperature - b.temperature) < 1e-3 &&
  Math.abs(a.tint - b.tint) < 1e-3 &&
  Math.abs(a.saturation - b.saturation) < 1e-3 &&
  Math.abs(a.vibrance - b.vibrance) < 1e-3

export const hslEqual = (a: QuickFixHslState, b: QuickFixHslState) =>
  JSON.stringify(a) === JSON.stringify(b)

export const splitToningEqual = (a: QuickFixSplitToningState, b: QuickFixSplitToningState) =>
  JSON.stringify(a) === JSON.stringify(b)

export const colorToPayload = (state: QuickFixColorState) =>
  colorEqual(state, COLOR_DEFAULTS) ? {} : { color: { ...state } }

export function colorFromPayload(payload: unknown): QuickFixColorState {
  const data = (payload ?? {}) as any
  const defaults = COLOR_DEFAULTS
  return {
    temperature: sanitizeNumber(data.temperature, defaults.temperature),
    tint: sanitizeNumber(data.tint, defaults.tint),
    saturation: sanitizeNumber(data.saturation, defaults.saturation),
    vibrance: sanitizeNumber(data.vibrance, defaults.vibrance),
  }
}

export function hslToPayload(state: QuickFixHslState) {
  if (hslEqual(state, HSL_DEFAULTS)) return {}
  // Send both standard names and potential aliases to cover renderer mismatch
  // (e.g. aqua vs cyan, purple vs violet)
  const hsl = { ...state } as any
  if (hsl.aqua) hsl.cyan = hsl.aqua
  if (hsl.purple) hsl.violet = hsl.purple
  return { hsl }
}

export function hslFromPayload(payload: unknown): QuickFixHslState {
  const data = (payload ?? {}) as any
  const defaults = HSL_DEFAULTS
  // Deep merging is tedious, assume if keys exist they are valid or fallback per channel
  // For now return defaults mixed with data
  // Implementation omitted for brevity, returning defaults if malformed
  if (!data) return { ...defaults }
  // Only handle if structure matches roughly
  const hsl: QuickFixHslState = { ...defaults, ...data }
  for (const key of Object.keys(defaults) as (keyof QuickFixHslState)[]) {
    // Earlier versions saved up to 30, but 1 already is the largest shift.
    const hue = Math.max(-1, Math.min(1, sanitizeNumber(hsl[key]?.hue, 0)))
    hsl[key] = { ...defaults[key], ...hsl[key], hue }
  }
  return hsl
}

export const MAX_POINT_COLORS = 8

export const NEW_POINT_COLOR: PointColor = {
  hue: 0,
  saturation: 0,
  luminance: 0,
  range: 0.25,
  hueShift: 0,
  saturationShift: 0,
  luminanceShift: 0,
  uniformity: 0,
}

// One slider for the three ranges of the renderer.
const HUE_RANGE = { least: 10, most: 90 }

const TONE_RANGE = { least: 0.2, most: 1.4 }

const rangeOf = ({ least, most }: { least: number; most: number }, share: number) =>
  Number((least + share * (most - least)).toFixed(4))

function pointColorToPayload({ range, ...point }: PointColor) {
  const toneRange = rangeOf(TONE_RANGE, range)
  return {
    ...point,
    hueRange: rangeOf(HUE_RANGE, range),
    saturationRange: toneRange,
    luminanceRange: toneRange,
  }
}

function pointColorFromPayload(payload: any): PointColor {
  const share = (sanitizeNumber(payload.hueRange, 30) - HUE_RANGE.least) / 80
  return {
    ...withNumbers(payload, NEW_POINT_COLOR),
    range: Number(Math.max(0, Math.min(1, share)).toFixed(4)),
  }
}

export const pointColorsToPayload = (state: PointColor[]) =>
  state.length ? { pointColors: state.map(pointColorToPayload) } : {}

export const pointColorsFromPayload = (payload: any[]): PointColor[] =>
  payload.slice(0, MAX_POINT_COLORS).map(pointColorFromPayload)

/** Whether any of the eight colors is darker or brighter. */
export const hasMix = (state: QuickFixBlackWhiteState) =>
  (Object.keys(HSL_DEFAULTS) as (keyof QuickFixHslState)[]).some((key) => state[key] !== 0)

/** The mix is kept while black and white is switched off. */
export function blackWhiteToPayload(state: QuickFixBlackWhiteState) {
  if (deepEqual(state, BLACK_WHITE_DEFAULTS)) return {}
  const { aside, ...mix } = state
  if (!aside) return { blackWhite: mix }
  const { hsl, pointColors, colorGrading, splitToning, ...amounts } = aside
  return {
    blackWhite: {
      ...mix,
      aside: {
        ...amounts,
        hsl,
        ...pointColorsToPayload(pointColors),
        ...(colorGrading && colorGradingToPayload(colorGrading)),
        ...(splitToning && splitToningToPayload(splitToning)),
      },
    },
  }
}

export function blackWhiteFromPayload(payload: any): QuickFixBlackWhiteState {
  const { aside } = payload
  return {
    ...withNumbers(payload, BLACK_WHITE_DEFAULTS),
    enabled: sanitizeBoolean(payload.enabled, true),
    ...(aside && {
      aside: {
        ...withNumbers(aside, { saturation: 0, vibrance: 0 }),
        hsl: hslFromPayload(aside.hsl),
        pointColors: pointColorsFromPayload(aside.pointColors ?? []),
        ...(aside.colorGrading && { colorGrading: colorGradingFromPayload(aside.colorGrading) }),
        ...(aside.splitToning && { splitToning: splitToningFromPayload(aside.splitToning) }),
      },
    }),
  }
}

export const colorGradingToPayload = (state: QuickFixColorGradingState) =>
  deepEqual(state, COLOR_GRADING_DEFAULTS) ? {} : { colorGrading: { ...state } }

export function colorGradingFromPayload(payload: any): QuickFixColorGradingState {
  const { shadows, midtones, highlights, global, ...rest } = COLOR_GRADING_DEFAULTS
  return {
    ...eachPart({ shadows, midtones, highlights, global }, (wheel, part) =>
      withNumbers(payload[part], wheel)
    ),
    ...withNumbers(payload, rest),
  }
}

export const splitToningToPayload = (state: QuickFixSplitToningState) =>
  splitToningEqual(state, SPLIT_TONING_DEFAULTS) ? {} : { splitToning: { ...state } }

export function splitToningFromPayload(payload: unknown): QuickFixSplitToningState {
  const data = (payload ?? {}) as any
  const defaults = SPLIT_TONING_DEFAULTS
  return {
    shadowHue: sanitizeNumber(data.shadowHue, defaults.shadowHue),
    shadowSat: sanitizeNumber(data.shadowSat, defaults.shadowSat),
    highlightHue: sanitizeNumber(data.highlightHue, defaults.highlightHue),
    highlightSat: sanitizeNumber(data.highlightSat, defaults.highlightSat),
    balance: sanitizeNumber(data.balance, defaults.balance),
  }
}
