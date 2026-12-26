import type { CropRect } from './types'
import type { CalibrationValues, Development, OwnProfile } from '../../shared/api/profiles'
import { mirrorCrop, type MirrorAxis } from './cropUtils'
import type { FilmKind, FilmPaper, FilmState, Rgb } from './film/types'
import { combineLayers } from './layers/layerState'
import type { Layer, LayerLook, RetouchStep } from './layers/types'
import { t } from '../../shared/i18n'

// --- State Definitions ---

export type QuickFixCropState = {
  rotation: number
  /** Keeps the shape of the frame. Without a frame, the crop is centred. */
  aspectRatio: number | null
  /** Visible part after the rotation, as fractions of the photo. */
  rect: CropRect | null
}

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

export type QuickFixColorState = {
  temperature: number
  tint: number
  saturation: number
  /** Saturation that changes pale colors more than strong ones. */
  vibrance: number
}

// New: Curves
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

// New: HSL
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

/** Shades of gray, in which every color can be darker (-1) or brighter (1). */
export type QuickFixBlackWhiteState = { enabled: boolean } & Record<keyof QuickFixHslState, number>

export type GradingWheel = { hue: number; saturation: number; luminance: number }
export type GradingPart = 'shadows' | 'midtones' | 'highlights' | 'global'
export type QuickFixColorGradingState = Record<GradingPart, GradingWheel> & {
  /** How much the parts overlap, from 0 to 1. */
  blending: number
  balance: number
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

// New: Split Toning
export type QuickFixSplitToningState = {
  shadowHue: number
  shadowSat: number
  highlightHue: number
  highlightSat: number
  balance: number
}

// Updated Detail (Sharpen, Clarity, Dehaze, Denoise)
export type QuickFixDetailState = {
  sharpenAmount: number
  sharpenRadius: number
  sharpenThreshold: number
  /** From 0 (everything) to 1 (only strong edges). */
  sharpenMasking: number
  texture: number
  clarity: number
  dehaze: number
  denoiseLuminance: number
  denoiseColor: number
  defringePurple: number
  defringeGreen: number
}

export type QuickFixGrainState = {
  amount: number
  size: 'fine' | 'medium' | 'coarse'
}

// New: Vignette
export type QuickFixVignetteState = {
  amount: number
  midpoint: number
  roundness: number
  feather: number
}

// Updated Geometry (Distortion)
export type QuickFixGeometryState = {
  vertical: number
  horizontal: number
  flipVertical: boolean
  flipHorizontal: boolean
  distortionK1: number
  distortionK2: number
}

/** How the RAW file becomes a picture, before all other edits. */
export type QuickFixProfileState = {
  /** Null for the standard profile. */
  id: string | null
  /** A profile that the user made, which counts instead of `id`. */
  own?: OwnProfile
}

/** What was measured with a color chart. It belongs to the camera and to the light. */
export type QuickFixCalibrationState = {
  camera: CalibrationValues | null
  /** What the sensor saw for gray, which replaces the white balance of the camera. */
  neutral: Rgb | null
}

/** A table that gives each of the finished colors another one. */
export type QuickFixLutState = { content: string; name: string; intensity: number }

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

// --- Defaults ---

const DEFAULT_CURVE = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
]

const DEFAULT_LEVELS: LevelRange = { black: 0, white: 1, gamma: 1, outBlack: 0, outWhite: 1 }
const DEFAULT_WHEEL: GradingWheel = { hue: 0, saturation: 0, luminance: 0 }
const DEFAULT_HSL_RANGE: HslRange = { hue: 0, saturation: 0, luminance: 0 }

// Helper for sanitization
function sanitizeNumber(value: unknown, defaultValue: number): number {
  return typeof value === 'number' && !isNaN(value) ? value : defaultValue
}

function sanitizeBoolean(value: unknown, defaultValue: boolean): boolean {
  return typeof value === 'boolean' ? value : defaultValue
}

function sanitizeCropRect(value: unknown): CropRect | null {
  const { x, y, width, height } = (value ?? {}) as Partial<CropRect>
  const inRange = [x, y, width, height].every(
    (entry) => typeof entry === 'number' && entry >= 0 && entry <= 1
  )
  return inRange && width && height ? { x: x!, y: y!, width, height } : null
}

function sanitizeCropSettings(payload: unknown): QuickFixCropState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.crop

  let ar = data.aspectRatio !== undefined ? data.aspectRatio : data.aspect_ratio

  if (typeof ar === 'string' && ar.includes(':')) {
    const parts = ar.split(':').map(Number)
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1]) && parts[1] !== 0) {
      ar = parts[0] / parts[1]
    } else {
      ar = null
    }
  }

  // Treat non-positive or non-finite values as null (Original/Free)
  const validAspectRatio = typeof ar === 'number' && Number.isFinite(ar) && ar > 0 ? ar : null

  return {
    rotation: sanitizeNumber(data.rotation, defaults.rotation),
    aspectRatio: validAspectRatio ?? defaults.aspectRatio,
    rect: sanitizeCropRect(data.rect),
  }
}

function sanitizeExposureSettings(payload: unknown): QuickFixExposureState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.exposure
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

function sanitizeColorSettings(payload: unknown): QuickFixColorState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.color
  return {
    temperature: sanitizeNumber(data.temperature, defaults.temperature),
    tint: sanitizeNumber(data.tint, defaults.tint),
    saturation: sanitizeNumber(data.saturation, defaults.saturation),
    vibrance: sanitizeNumber(data.vibrance, defaults.vibrance),
  }
}

function sanitizeDetailSettings(payload: unknown): QuickFixDetailState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.detail
  return {
    sharpenAmount: sanitizeNumber(data.sharpenAmount, defaults.sharpenAmount),
    sharpenRadius: sanitizeNumber(data.sharpenRadius, defaults.sharpenRadius),
    sharpenThreshold: sanitizeNumber(data.sharpenThreshold, defaults.sharpenThreshold),
    clarity: sanitizeNumber(data.clarity, defaults.clarity),
    dehaze: sanitizeNumber(data.dehaze, defaults.dehaze),
    denoiseLuminance: sanitizeNumber(data.denoiseLuminance, defaults.denoiseLuminance),
    denoiseColor: sanitizeNumber(data.denoiseColor, defaults.denoiseColor),
    sharpenMasking: sanitizeNumber(data.sharpenMasking, defaults.sharpenMasking),
    texture: sanitizeNumber(data.texture, defaults.texture),
    defringePurple: sanitizeNumber(data.defringePurple, defaults.defringePurple),
    defringeGreen: sanitizeNumber(data.defringeGreen, defaults.defringeGreen),
  }
}

function sanitizeGrainSettings(payload: unknown): QuickFixGrainState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.grain
  return {
    amount: sanitizeNumber(data.amount, defaults.amount),
    size: ['fine', 'medium', 'coarse'].includes(data.size) ? data.size : defaults.size,
  }
}

function sanitizeGeometrySettings(payload: unknown): QuickFixGeometryState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.geometry
  return {
    vertical: sanitizeNumber(data.vertical, defaults.vertical),
    horizontal: sanitizeNumber(data.horizontal, defaults.horizontal),
    flipVertical: sanitizeBoolean(data.flipVertical, defaults.flipVertical),
    flipHorizontal: sanitizeBoolean(data.flipHorizontal, defaults.flipHorizontal),
    distortionK1: sanitizeNumber(data.distortionK1, defaults.distortionK1),
    distortionK2: sanitizeNumber(data.distortionK2, defaults.distortionK2),
  }
}

function sanitizeCurvesSettings(payload: unknown): QuickFixCurvesState {
  const data = (payload ?? {}) as any
  // Simplified sanitizer - rely on valid structure or defaults
  // In a real app we'd validate the points array structure
  const defaults = DEFAULT_STATE.curves
  return {
    intensity: sanitizeNumber(data.intensity, defaults.intensity),
    master: Array.isArray(data.master) ? data.master : [...defaults.master],
    red: Array.isArray(data.red) ? data.red : [...defaults.red],
    green: Array.isArray(data.green) ? data.green : [...defaults.green],
    blue: Array.isArray(data.blue) ? data.blue : [...defaults.blue],
    luminance: Array.isArray(data.luminance) ? data.luminance : [...defaults.luminance],
  }
}

function sanitizeHslSettings(payload: unknown): QuickFixHslState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.hsl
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

function sanitizeSplitToningSettings(payload: unknown): QuickFixSplitToningState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.splitToning
  return {
    shadowHue: sanitizeNumber(data.shadowHue, defaults.shadowHue),
    shadowSat: sanitizeNumber(data.shadowSat, defaults.shadowSat),
    highlightHue: sanitizeNumber(data.highlightHue, defaults.highlightHue),
    highlightSat: sanitizeNumber(data.highlightSat, defaults.highlightSat),
    balance: sanitizeNumber(data.balance, defaults.balance),
  }
}

/** The numbers of `defaults`, with those that `data` has. */
function withNumbers<T extends object>(data: unknown, defaults: T): T {
  const given = (data ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [
      key,
      typeof value === 'number' ? sanitizeNumber(given[key], value) : value,
    ])
  ) as T
}

const eachPart = <K extends string, V>(parts: Record<K, V>, change: (value: V, key: K) => V) =>
  Object.fromEntries(
    Object.entries(parts).map(([key, value]) => [key, change(value as V, key as K)])
  ) as Record<K, V>

function sanitizeColorGrading(payload: any): QuickFixColorGradingState {
  const { shadows, midtones, highlights, global, ...rest } = DEFAULT_STATE.colorGrading
  return {
    ...eachPart({ shadows, midtones, highlights, global }, (wheel, part) =>
      withNumbers(payload[part], wheel)
    ),
    ...withNumbers(payload, rest),
  }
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

function sanitizeVignetteSettings(payload: unknown): QuickFixVignetteState {
  const data = (payload ?? {}) as any
  const defaults = DEFAULT_STATE.vignette
  return {
    amount: sanitizeNumber(data.amount, defaults.amount),
    midpoint: sanitizeNumber(data.midpoint, defaults.midpoint),
    roundness: sanitizeNumber(data.roundness, defaults.roundness),
    feather: sanitizeNumber(data.feather, defaults.feather),
  }
}

const isRgb = (value: unknown): value is Rgb =>
  Array.isArray(value) && value.length === 3 && value.every((entry) => Number.isFinite(entry))

function sanitizeFilm(payload: any): FilmState | null {
  const kinds: FilmKind[] = ['color', 'bw', 'slide']
  if (!kinds.includes(payload?.kind) || !isRgb(payload.black) || !isRgb(payload.white)) return null
  const paper = payload.paper ?? null
  const plain = { contrast: 0, saturation: 1 }
  return {
    kind: payload.kind,
    black: payload.black,
    white: payload.white,
    ...withNumbers(payload, {
      brightness: 0,
      contrast: 0,
      blacks: 0,
      whites: 0,
      temperature: 0,
      tint: 0,
      saturation: 1,
    }),
    profile: typeof payload.profile === 'string' ? payload.profile : null,
    paper:
      paper &&
      ({
        ...withNumbers(paper, plain),
        curve: isRgb(paper.curve) ? paper.curve : [1, 1, 1],
        low: isRgb(paper.low) ? paper.low : [0, 0, 0],
        high: isRgb(paper.high) ? paper.high : [1, 1, 1],
      } satisfies FilmPaper | null),
  }
}

const DEFAULT_STATE: QuickFixState = {
  film: null,
  profile: { id: null },
  calibration: { camera: null, neutral: null },
  crop: { rotation: 0, aspectRatio: null, rect: null },
  exposure: {
    exposure: 0,
    contrast: 1,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    brightness: 0,
  },
  color: { temperature: 0, tint: 0, saturation: 0, vibrance: 0 },
  curves: {
    intensity: 1,
    master: [...DEFAULT_CURVE],
    red: [...DEFAULT_CURVE],
    green: [...DEFAULT_CURVE],
    blue: [...DEFAULT_CURVE],
    luminance: [...DEFAULT_CURVE],
  },
  levels: {
    master: { ...DEFAULT_LEVELS },
    red: { ...DEFAULT_LEVELS },
    green: { ...DEFAULT_LEVELS },
    blue: { ...DEFAULT_LEVELS },
  },
  hsl: {
    red: { ...DEFAULT_HSL_RANGE },
    orange: { ...DEFAULT_HSL_RANGE },
    yellow: { ...DEFAULT_HSL_RANGE },
    green: { ...DEFAULT_HSL_RANGE },
    aqua: { ...DEFAULT_HSL_RANGE },
    blue: { ...DEFAULT_HSL_RANGE },
    purple: { ...DEFAULT_HSL_RANGE },
    magenta: { ...DEFAULT_HSL_RANGE },
  },
  pointColors: [],
  blackWhite: {
    enabled: false,
    red: 0,
    orange: 0,
    yellow: 0,
    green: 0,
    aqua: 0,
    blue: 0,
    purple: 0,
    magenta: 0,
  },
  colorGrading: {
    shadows: { ...DEFAULT_WHEEL },
    midtones: { ...DEFAULT_WHEEL },
    highlights: { ...DEFAULT_WHEEL },
    global: { ...DEFAULT_WHEEL },
    blending: 0.5,
    balance: 0,
  },
  splitToning: {
    shadowHue: 0,
    shadowSat: 0,
    highlightHue: 0,
    highlightSat: 0,
    balance: 0,
  },
  lut: null,
  detail: {
    sharpenAmount: 0,
    sharpenRadius: 1.0,
    sharpenThreshold: 0,
    sharpenMasking: 0,
    texture: 0,
    clarity: 0,
    dehaze: 0,
    denoiseLuminance: 0,
    denoiseColor: 0,
    defringePurple: 0,
    defringeGreen: 0,
  },
  grain: { amount: 0, size: 'medium' },
  vignette: { amount: 0, midpoint: 0.5, roundness: 0.5, feather: 0.5 },
  geometry: {
    vertical: 0,
    horizontal: 0,
    flipVertical: false,
    flipHorizontal: false,
    distortionK1: 0,
    distortionK2: 0,
  },
  retouch: [],
  layers: [],
}

/** The groups that a layer has as well. */
export const LAYER_GROUPS = [
  'exposure',
  'color',
  'levels',
  'curves',
  'hsl',
  'pointColors',
  'blackWhite',
  'colorGrading',
  'splitToning',
  'detail',
] as const satisfies (keyof LayerLook)[]

function lookOf(state: LayerLook): LayerLook {
  return Object.fromEntries(LAYER_GROUPS.map((group) => [group, state[group]])) as LayerLook
}

export const createLayerLook = (): LayerLook => lookOf(createDefaultQuickFixState())

/** Whether a layer changes anything where it applies. */
export function hasLayerLook({ look }: { look: LayerLook }) {
  const plain = createDefaultQuickFixState()
  return !areQuickFixStatesEqual({ ...plain, ...look }, plain)
}

/** The photo as if the adjustments of the layer were its own, for the same controls. */
export function focusLayer(state: QuickFixState, layerId: string | null): QuickFixState {
  const layer = state.layers.find(({ id }) => id === layerId)
  return layer ? { ...state, ...layer.look } : state
}

/** The opposite of `focusLayer`: `focused` with its adjustments in the layer. */
export function unfocusLayer(
  state: QuickFixState,
  layerId: string | null,
  focused: QuickFixState
): QuickFixState {
  if (!state.layers.some(({ id }) => id === layerId)) return focused
  const layers = focused.layers.map((layer) =>
    layer.id === layerId ? { ...layer, look: lookOf(focused) } : layer
  )
  return { ...focused, ...lookOf(state), layers }
}

export function createDefaultQuickFixState(): QuickFixState {
  // Deep clone defaults
  return JSON.parse(JSON.stringify(DEFAULT_STATE))
}

export function cloneQuickFixState(state: QuickFixState): QuickFixState {
  return JSON.parse(JSON.stringify(state))
}

// --- Equality Checks (Simplified via JSON for complex objects or explicit) ---

// Helper for deep equality of simpler objects
function deepEqual(a: any, b: any): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

const cropDefaults = DEFAULT_STATE.crop
const exposureDefaults = DEFAULT_STATE.exposure
const colorDefaults = DEFAULT_STATE.color
const detailDefaults = DEFAULT_STATE.detail
const grainDefaults = DEFAULT_STATE.grain
const geometryDefaults = DEFAULT_STATE.geometry
const curvesDefaults = DEFAULT_STATE.curves
const hslDefaults = DEFAULT_STATE.hsl
const splitToningDefaults = DEFAULT_STATE.splitToning
const vignetteDefaults = DEFAULT_STATE.vignette

export const cropEqual = (a: QuickFixCropState, b: QuickFixCropState) => {
  if (Math.abs(a.rotation - b.rotation) >= 1e-3) return false
  if (!deepEqual(a.rect, b.rect)) return false
  if (a.aspectRatio === b.aspectRatio) return true
  if (typeof a.aspectRatio === 'number' && typeof b.aspectRatio === 'number') {
    return Math.abs(a.aspectRatio - b.aspectRatio) < 1e-4
  }
  return false
}

export const exposureEqual = (a: QuickFixExposureState, b: QuickFixExposureState) =>
  Math.abs(a.exposure - b.exposure) < 1e-3 &&
  Math.abs(a.contrast - b.contrast) < 1e-3 &&
  Math.abs(a.highlights - b.highlights) < 1e-3 &&
  Math.abs(a.shadows - b.shadows) < 1e-3 &&
  Math.abs(a.whites - b.whites) < 1e-3 &&
  Math.abs(a.blacks - b.blacks) < 1e-3 &&
  Math.abs(a.brightness - b.brightness) < 1e-3

export const colorEqual = (a: QuickFixColorState, b: QuickFixColorState) =>
  Math.abs(a.temperature - b.temperature) < 1e-3 &&
  Math.abs(a.tint - b.tint) < 1e-3 &&
  Math.abs(a.saturation - b.saturation) < 1e-3 &&
  Math.abs(a.vibrance - b.vibrance) < 1e-3

export const detailEqual = (a: QuickFixDetailState, b: QuickFixDetailState) =>
  Math.abs(a.sharpenAmount - b.sharpenAmount) < 1e-3 &&
  Math.abs(a.sharpenRadius - b.sharpenRadius) < 1e-3 &&
  Math.abs(a.sharpenThreshold - b.sharpenThreshold) < 1e-3 &&
  Math.abs(a.clarity - b.clarity) < 1e-3 &&
  Math.abs(a.dehaze - b.dehaze) < 1e-3 &&
  Math.abs(a.denoiseLuminance - b.denoiseLuminance) < 1e-3 &&
  Math.abs(a.denoiseColor - b.denoiseColor) < 1e-3 &&
  Math.abs(a.sharpenMasking - b.sharpenMasking) < 1e-3 &&
  Math.abs(a.texture - b.texture) < 1e-3 &&
  Math.abs(a.defringePurple - b.defringePurple) < 1e-3 &&
  Math.abs(a.defringeGreen - b.defringeGreen) < 1e-3

export const grainEqual = (a: QuickFixGrainState, b: QuickFixGrainState) =>
  Math.abs(a.amount - b.amount) < 1e-3 && a.size === b.size

export const geometryEqual = (a: QuickFixGeometryState, b: QuickFixGeometryState) =>
  Math.abs(a.vertical - b.vertical) < 1e-3 &&
  Math.abs(a.horizontal - b.horizontal) < 1e-3 &&
  a.flipVertical === b.flipVertical &&
  a.flipHorizontal === b.flipHorizontal &&
  Math.abs(a.distortionK1 - b.distortionK1) < 1e-3 &&
  Math.abs(a.distortionK2 - b.distortionK2) < 1e-3

// Simplified deep equals for complex objects
export const curvesEqual = (a: QuickFixCurvesState, b: QuickFixCurvesState) =>
  JSON.stringify(a) === JSON.stringify(b)
export const hslEqual = (a: QuickFixHslState, b: QuickFixHslState) =>
  JSON.stringify(a) === JSON.stringify(b)
export const splitToningEqual = (a: QuickFixSplitToningState, b: QuickFixSplitToningState) =>
  JSON.stringify(a) === JSON.stringify(b)
export const vignetteEqual = (a: QuickFixVignetteState, b: QuickFixVignetteState) =>
  JSON.stringify(a) === JSON.stringify(b)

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
    case 'crop':
      return cropEqual(state.crop, cropDefaults)
    case 'exposure':
      return exposureEqual(state.exposure, exposureDefaults)
    case 'color':
      return colorEqual(state.color, colorDefaults)
    case 'detail':
      return detailEqual(state.detail, detailDefaults)
    case 'grain':
      return grainEqual(state.grain, grainDefaults)
    case 'geometry':
      return geometryEqual(state.geometry, geometryDefaults)
    case 'curves':
      return curvesEqual(state.curves, curvesDefaults)
    case 'hsl':
      return hslEqual(state.hsl, hslDefaults)
    case 'splitToning':
      return splitToningEqual(state.splitToning, splitToningDefaults)
    case 'vignette':
      return vignetteEqual(state.vignette, vignetteDefaults)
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
  return { ...cloneQuickFixState(state), [group]: createDefaultQuickFixState()[group] }
}

/**
 * Mirrors a photo as it is shown, with its crop, angle and perspective. Masks and repairs
 * belong to places in the photo and go along by themselves.
 */
export function mirrorEdits(state: QuickFixState, axis: MirrorAxis): QuickFixState {
  const next = cloneQuickFixState(state)
  next.crop = mirrorCrop(state.crop, axis)
  if (axis === 'horizontal') {
    next.geometry.flipHorizontal = !state.geometry.flipHorizontal
    next.geometry.horizontal = 0 - state.geometry.horizontal
  } else {
    next.geometry.flipVertical = !state.geometry.flipVertical
    next.geometry.vertical = 0 - state.geometry.vertical
  }
  return next
}

/**
 * Transfers an edit to another photo: only the groups that differ between
 * `before` and `after` change, everything else on the photo stays. Repairs, and layers
 * that were painted or found, only fit the photo they were made for.
 */
export function copyChangedGroups(
  before: QuickFixState,
  after: QuickFixState,
  target: QuickFixState
): QuickFixState {
  const next: Record<string, unknown> = { ...target }
  for (const group of Object.keys(after) as QuickFixGroupKey[]) {
    if (!deepEqual(before[group], after[group])) next[group] = after[group]
  }
  if (before.film && after.film && target.film && next.film !== target.film) {
    // Every scan has its own values, so only those that were changed go along.
    const changes = Object.entries(after.film).filter(
      ([name, value]) => !deepEqual(value, before.film![name as keyof FilmState])
    )
    next.film = { ...target.film, ...Object.fromEntries(changes) }
  }
  next.retouch = target.retouch
  if (next.layers !== target.layers) next.layers = combineLayers(after.layers, target.layers)
  return cloneQuickFixState(next as QuickFixState)
}

/**
 * The look of `look` with what belongs to the photo of `framing`: film, calibration, crop, geometry,
 * repairs, and layers that were painted or found in it. A look without a camera profile suits all of
 * them, so the one of `framing` stays.
 */
export function withFraming(look: QuickFixState, framing: QuickFixState): QuickFixState {
  const profile = isQuickFixGroupDefault(look, 'profile') ? framing.profile : look.profile
  return cloneQuickFixState({
    ...look,
    profile,
    film: framing.film,
    calibration: framing.calibration,
    crop: framing.crop,
    geometry: framing.geometry,
    retouch: framing.retouch,
    layers: combineLayers(look.layers, framing.layers),
  })
}

/** Edits that can go to other photos one by one, as they are named in the edit panel. */
const COPIED_GROUPS: { group: QuickFixGroupKey; title: string }[] = [
  { group: 'film', title: t('Film development') },
  { group: 'profile', title: t('Profile') },
  { group: 'calibration', title: t('Calibration') },
  { group: 'exposure', title: t('Exposure') },
  { group: 'color', title: t('Color') },
  { group: 'levels', title: t('Levels') },
  { group: 'curves', title: t('Curves') },
  { group: 'hsl', title: 'HSL' },
  { group: 'pointColors', title: t('Point Color') },
  { group: 'blackWhite', title: t('Black & White') },
  { group: 'colorGrading', title: t('Color Grading') },
  { group: 'detail', title: t('Detail & Denoise') },
  { group: 'splitToning', title: t('Split Toning') },
  { group: 'lut', title: t('Lookup Table') },
  { group: 'grain', title: t('Grain') },
  { group: 'vignette', title: t('Vignette') },
  { group: 'layers', title: t('Layers') },
  { group: 'crop', title: t('Crop & Align') },
  { group: 'geometry', title: t('Geometry') },
]

/** Those that were changed in a photo. Repairs only fit the photo they were made for. */
export function groupsToCopy(state: QuickFixState | null | undefined) {
  if (!state) return []
  const layers = withFraming(state, createDefaultQuickFixState()).layers
  return COPIED_GROUPS.filter(({ group }) => !isQuickFixGroupDefault({ ...state, layers }, group))
}

/** Replaces the chosen groups of `target`. The caller fits the crop to the photo. */
export function copyGroups(
  source: QuickFixState,
  target: QuickFixState,
  groups: ReadonlySet<QuickFixGroupKey>
): QuickFixState {
  const next: Record<string, unknown> = { ...target }
  for (const group of groups) next[group] = source[group]
  next.retouch = target.retouch
  if (groups.has('layers')) next.layers = combineLayers(source.layers, target.layers)
  return cloneQuickFixState(next as QuickFixState)
}

/** The photo without edits, framed as it is now. Of film, this is the scan. */
export const withoutLook = (state: QuickFixState): QuickFixState => ({
  ...withFraming(createDefaultQuickFixState(), state),
  film: null,
  profile: { id: null },
  calibration: { camera: null, neutral: null },
  retouch: [],
  layers: [],
})

/** Whether there are edits other than crop, geometry and the development of film. */
export const hasLook = (state: QuickFixState | null | undefined): state is QuickFixState =>
  Boolean(state) &&
  hasQuickFixAdjustments({
    ...state!,
    film: null,
    crop: DEFAULT_STATE.crop,
    geometry: DEFAULT_STATE.geometry,
  })

/** Whether there are edits that suit other photos too. */
export const hasPortableLook = (state: QuickFixState | null | undefined): state is QuickFixState =>
  Boolean(state) && hasQuickFixAdjustments(withFraming(state!, createDefaultQuickFixState()))

// --- Payload Conversion ---

/** How the server develops the RAW file, or null for the standard. */
export function developmentOf(state: QuickFixState | null | undefined): Development | null {
  if (!state) return null
  const { profile, calibration } = state
  const development: Development = {
    ...(profile.id && !profile.own && { profile: profile.id }),
    ...(profile.own && { ownProfile: profile.own }),
    ...(calibration.camera && { calibration: calibration.camera }),
    ...(calibration.neutral && { neutral: calibration.neutral }),
  }
  return Object.keys(development).length ? development : null
}

export function quickFixStateToPayload(state: QuickFixState): any | null {
  // Returning 'any' to match adjustments expected structure
  if (!hasQuickFixAdjustments(state)) return null

  const payload: any = {}

  if (state.film) {
    const { profile, paper, ...film } = state.film
    payload.film = { ...film, ...(profile && { profile }), ...(paper && { paper }) }
  }

  Object.assign(payload, developmentOf(state))
  if (state.lut) {
    const { content, name, intensity } = state.lut
    payload.lut = { externalId: content, name, intensity }
  }

  // Crop
  if (!isQuickFixGroupDefault(state, 'crop')) {
    payload.crop = {
      rotation: state.crop.rotation,
      aspect_ratio: state.crop.aspectRatio ?? undefined,
      rect: state.crop.rect ?? undefined,
    }
  }

  // Exposure
  if (!isQuickFixGroupDefault(state, 'exposure')) {
    payload.exposure = { ...state.exposure }
  }

  // Color
  if (!isQuickFixGroupDefault(state, 'color')) {
    payload.color = { ...state.color }
  }

  // Curves
  if (!isQuickFixGroupDefault(state, 'curves')) {
    payload.curves = {
      intensity: state.curves.intensity,
      master: { points: state.curves.master },
      red: { points: state.curves.red },
      green: { points: state.curves.green },
      blue: { points: state.curves.blue },
    }
    // The renderer calculates this one for every pixel, even if it changes nothing.
    if (!deepEqual(state.curves.luminance, curvesDefaults.luminance))
      payload.curves.luminance = { points: state.curves.luminance }
  }

  if (!isQuickFixGroupDefault(state, 'levels')) payload.levels = { ...state.levels }
  if (state.pointColors.length) payload.pointColors = state.pointColors.map(pointColorToPayload)
  // The mix is kept while black and white is switched off.
  if (!isQuickFixGroupDefault(state, 'blackWhite')) payload.blackWhite = { ...state.blackWhite }
  if (!isQuickFixGroupDefault(state, 'colorGrading'))
    payload.colorGrading = { ...state.colorGrading }

  // HSL
  if (!isQuickFixGroupDefault(state, 'hsl')) {
    // Send both standard names and potential aliases to cover renderer mismatch
    // (e.g. aqua vs cyan, purple vs violet)
    const hsl = { ...state.hsl } as any
    if (hsl.aqua) hsl.cyan = hsl.aqua
    if (hsl.purple) hsl.violet = hsl.purple
    payload.hsl = hsl
  }

  // Split Toning
  if (!isQuickFixGroupDefault(state, 'splitToning')) {
    payload.splitToning = { ...state.splitToning }
  }

  // Detail (Split into Sharpen, Clarity, Dehaze, Denoise)
  const d = state.detail
  if (
    d.sharpenAmount !== 0 ||
    d.sharpenRadius !== 1.0 ||
    d.sharpenThreshold !== 0 ||
    d.sharpenMasking !== 0
  ) {
    payload.sharpen = {
      amount: d.sharpenAmount,
      radius: d.sharpenRadius,
      threshold: d.sharpenThreshold,
      masking: d.sharpenMasking,
    }
  }
  if (d.texture !== 0) payload.texture = { amount: d.texture }
  if (d.defringePurple !== 0 || d.defringeGreen !== 0)
    payload.defringe = { purple: d.defringePurple, green: d.defringeGreen }
  if (d.clarity !== 0) {
    payload.clarity = { amount: d.clarity }
  }
  if (d.dehaze !== 0) {
    payload.dehaze = { amount: d.dehaze }
  }
  if (d.denoiseLuminance !== 0 || d.denoiseColor !== 0) {
    payload.denoise = {
      luminance: d.denoiseLuminance,
      color: d.denoiseColor,
    }
  }

  // Grain
  if (!isQuickFixGroupDefault(state, 'grain')) {
    payload.grain = { ...state.grain }
  }

  // Vignette
  if (!isQuickFixGroupDefault(state, 'vignette')) {
    payload.vignette = { ...state.vignette }
  }

  // Geometry
  if (!isQuickFixGroupDefault(state, 'geometry')) {
    payload.geometry = {
      vertical: state.geometry.vertical,
      horizontal: state.geometry.horizontal,
      flipVertical: state.geometry.flipVertical,
      flipHorizontal: state.geometry.flipHorizontal,
    }
    // Distortion is separate in renderer
    if (state.geometry.distortionK1 !== 0 || state.geometry.distortionK2 !== 0) {
      payload.distortion = {
        k1: state.geometry.distortionK1,
        k2: state.geometry.distortionK2,
      }
    }
  }

  if (state.retouch.length) payload.retouch = state.retouch

  if (state.layers.length) {
    payload.layers = state.layers.map(({ look, ...layer }) => ({
      ...layer,
      adjustments: quickFixStateToPayload({ ...createDefaultQuickFixState(), ...look }) ?? {},
    }))
  }

  return Object.keys(payload).length ? payload : null
}

/** The edits that the browser renders. The server develops the RAW file before. */
export function renderedPayload(state: QuickFixState): any | null {
  return quickFixStateToPayload({
    ...state,
    profile: { id: null },
    calibration: { camera: null, neutral: null },
  })
}

// --- Sanitization (from API) ---
// Simplified for now, relying on defaults if missing.
// Implementing proper sanitization requires mirroring the structure check.
// Since we are primarily 'pushing' state to renderer, incoming from API is for loading presets?
// Assuming yes.

export function quickFixStateFromApi(payload: unknown): QuickFixState | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as any
  const next = createDefaultQuickFixState()

  if (p.film) next.film = sanitizeFilm(p.film)
  if (typeof p.profile === 'string' && p.profile) next.profile = { id: p.profile }
  if (p.ownProfile?.look) next.profile = { id: null, own: p.ownProfile }
  if (p.calibration?.lights?.length) next.calibration.camera = p.calibration
  if (isRgb(p.neutral)) next.calibration.neutral = p.neutral
  if (typeof p.lut?.externalId === 'string')
    next.lut = {
      content: p.lut.externalId,
      name: typeof p.lut.name === 'string' ? p.lut.name : t('Lookup table'),
      intensity: sanitizeNumber(p.lut.intensity, 1),
    }

  // Crop
  if (p.crop) {
    next.crop = sanitizeCropSettings(p.crop)
  }

  // Exposure
  if (p.exposure) {
    next.exposure = sanitizeExposureSettings(p.exposure)
  }

  // Color
  if (p.color) {
    next.color = sanitizeColorSettings(p.color)
  }

  // Curves (API: { intensity, master: { points: [] }, ... }) -> State: { intensity, master: [], ... }
  if (p.curves) {
    const c = p.curves
    if (typeof c.intensity === 'number') next.curves.intensity = c.intensity

    // Helper to extract points
    const extractPoints = (channel: any) => {
      if (channel && Array.isArray(channel.points)) {
        return channel.points.map((pt: any) => ({ x: Number(pt.x), y: Number(pt.y) }))
      }
      return null
    }

    const m = extractPoints(c.master)
    if (m) next.curves.master = m
    const r = extractPoints(c.red)
    if (r) next.curves.red = r
    const g = extractPoints(c.green)
    if (g) next.curves.green = g
    const b = extractPoints(c.blue)
    if (b) next.curves.blue = b
    const l = extractPoints(c.luminance)
    if (l) next.curves.luminance = l
  }

  if (p.levels)
    next.levels = eachPart(next.levels, (range, channel) => withNumbers(p.levels[channel], range))
  if (Array.isArray(p.pointColors))
    next.pointColors = p.pointColors.slice(0, MAX_POINT_COLORS).map(pointColorFromPayload)
  if (p.blackWhite)
    next.blackWhite = {
      ...withNumbers(p.blackWhite, next.blackWhite),
      enabled: sanitizeBoolean(p.blackWhite.enabled, true),
    }
  if (p.colorGrading) next.colorGrading = sanitizeColorGrading(p.colorGrading)
  if (p.texture) next.detail.texture = sanitizeNumber(p.texture.amount, 0)
  if (p.defringe) {
    next.detail.defringePurple = sanitizeNumber(p.defringe.purple, 0)
    next.detail.defringeGreen = sanitizeNumber(p.defringe.green, 0)
  }

  // HSL
  if (p.hsl) {
    next.hsl = sanitizeHslSettings(p.hsl)
  }

  // Split Toning
  if (p.splitToning) {
    next.splitToning = sanitizeSplitToningSettings(p.splitToning)
  }

  // Detail (Flattening)
  // Sharpen
  if (p.sharpen) {
    if (typeof p.sharpen.amount === 'number') next.detail.sharpenAmount = p.sharpen.amount
    if (typeof p.sharpen.radius === 'number') next.detail.sharpenRadius = p.sharpen.radius
    if (typeof p.sharpen.threshold === 'number') next.detail.sharpenThreshold = p.sharpen.threshold
    if (typeof p.sharpen.masking === 'number') next.detail.sharpenMasking = p.sharpen.masking
  }
  // Clarity
  if (p.clarity && typeof p.clarity.amount === 'number') {
    next.detail.clarity = p.clarity.amount
  }
  // Dehaze
  if (p.dehaze && typeof p.dehaze.amount === 'number') {
    next.detail.dehaze = p.dehaze.amount
  }
  // Denoise
  if (p.denoise) {
    if (typeof p.denoise.luminance === 'number') next.detail.denoiseLuminance = p.denoise.luminance
    if (typeof p.denoise.color === 'number') next.detail.denoiseColor = p.denoise.color
  }

  // Grain
  if (p.grain) {
    next.grain = sanitizeGrainSettings(p.grain)
  }

  // Vignette
  if (p.vignette) {
    next.vignette = sanitizeVignetteSettings(p.vignette)
  }

  // Geometry
  if (p.geometry) {
    next.geometry = sanitizeGeometrySettings(p.geometry)
  }
  // Distortion (Merged into geometry in state)
  if (p.distortion) {
    if (typeof p.distortion.k1 === 'number') next.geometry.distortionK1 = p.distortion.k1
    if (typeof p.distortion.k2 === 'number') next.geometry.distortionK2 = p.distortion.k2
  }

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
    }))
  }

  return next
}

// ... (imports remain)
