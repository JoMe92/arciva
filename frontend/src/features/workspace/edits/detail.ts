import { sanitizeNumber } from './values'
import type { QuickFixLookState } from './looks'

/** Detail, grain and vignette. */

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
  /** The simple grain. Without meaning if there is a film. */
  size: 'fine' | 'medium' | 'coarse'
  /** A film of the library. All others but `seed` only count with it. */
  profile?: string
  /** Times the size of the grain of this film. */
  scale?: number
  roughness?: number
  /** Of the film: 35 mm, 6x7 or 4x5. */
  format?: 'small' | 'medium' | 'large'
  /** The share of independent colors. Without it, that of the film counts. */
  color?: number
  shadows?: number
  midtones?: number
  highlights?: number
  /** Which grain is where. Each photo has its own and keeps it when it gets edits of another. */
  seed?: number
}

export type QuickFixVignetteState = {
  amount: number
  midpoint: number
  roundness: number
  feather: number
}

export const DETAIL_DEFAULTS: QuickFixDetailState = {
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
}

export const GRAIN_DEFAULTS: QuickFixGrainState = { amount: 0, size: 'medium' }

/** What counts with a film for as long as nobody changes it. */
export const FILM_GRAIN_DEFAULTS = {
  scale: 1,
  roughness: 0.5,
  format: 'small',
  shadows: 1,
  midtones: 1,
  highlights: 1,
} as const

export const VIGNETTE_DEFAULTS: QuickFixVignetteState = {
  amount: 0,
  midpoint: 0.5,
  roundness: 0.5,
  feather: 0.5,
}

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

const NUMBERS_OF_FILM = [
  'scale',
  'roughness',
  'color',
  'shadows',
  'midtones',
  'highlights',
] as const

const filmGrainEqual = (a: QuickFixGrainState, b: QuickFixGrainState) => {
  const [one, other] = [a, b].map((grain) => ({ color: -1, ...FILM_GRAIN_DEFAULTS, ...grain }))
  return (
    one.format === other.format &&
    NUMBERS_OF_FILM.every((name) => Math.abs(one[name] - other[name]) < 1e-3)
  )
}

/**
 * The seed counts as well: grain with an amount of 0 and a seed was switched off by the user, and
 * takes the place of the grain of a look.
 */
export const grainEqual = (a: QuickFixGrainState, b: QuickFixGrainState) =>
  Math.abs(a.amount - b.amount) < 1e-3 &&
  a.size === b.size &&
  a.profile === b.profile &&
  a.seed === b.seed &&
  (!a.profile || filmGrainEqual(a, b))

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

/** Grain for the photo that had `own` before. Without a seed, all photos have the same pattern. */
export const withOwnSeed = (
  grain: QuickFixGrainState,
  own: QuickFixGrainState
): QuickFixGrainState =>
  // The simple grain of older photos has none, and has to look as it always did.
  grain.profile || grain.seed !== undefined ? { ...grain, seed: own.seed ?? newSeed() } : grain

/** For values that are compared or saved as a look, where the pattern of a photo does not count. */
export const withoutSeed = ({ seed: _seed, ...grain }: QuickFixGrainState): QuickFixGrainState =>
  grain

export type GrainOfLook = { name: string; grain: QuickFixGrainState }

/** The grain that the look of a photo brings along. It counts if the photo has none itself. */
export function grainOfLook({ look }: { look: QuickFixLookState | null }): GrainOfLook | null {
  if (!look?.adjustments.grain || look.strength === 0) return null
  const grain = grainFromPayload(look.adjustments.grain)
  return grain.amount > 0 ? { name: look.name, grain } : null
}

/** Grain without a seed has this pattern in the renderer. */
const STANDARD_SEED = 42

/** Also grain that was switched off here, which then hides that of the look. */
export const isOwnGrain = ({ amount, profile, seed }: QuickFixGrainState) =>
  amount > 0 || profile !== undefined || seed !== undefined

type WithGrain = { grain: QuickFixGrainState; look: QuickFixLookState | null }

/** The grain that the photo has now, its own or that of its look, as if it was its own. */
export function grainNow({ grain, look }: WithGrain): QuickFixGrainState {
  const ofLook = isOwnGrain(grain) ? null : grainOfLook({ look })
  if (!ofLook || !look) return grain
  const { amount, seed = STANDARD_SEED } = ofLook.grain
  return { ...ofLook.grain, amount: Number((amount * look.strength).toFixed(4)), seed }
}

/** Changes the grain that the photo has now. That of a look becomes its own by this. */
export function withGrainValues<T extends WithGrain>(
  state: T,
  values: Partial<QuickFixGrainState>
): T {
  const grain = { ...grainNow(state), ...values }
  // Without a seed, an amount of 0 would bring back the grain of the look.
  if (grain.seed === undefined && grainOfLook(state)) grain.seed = STANDARD_SEED
  return { ...state, grain }
}

export const vignetteEqual = (a: QuickFixVignetteState, b: QuickFixVignetteState) =>
  JSON.stringify(a) === JSON.stringify(b)

/** The renderer has a step of its own for each of them. */
export function detailToPayload(d: QuickFixDetailState) {
  const payload: any = {}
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
  if (d.clarity !== 0) payload.clarity = { amount: d.clarity }
  if (d.dehaze !== 0) payload.dehaze = { amount: d.dehaze }
  if (d.denoiseLuminance !== 0 || d.denoiseColor !== 0)
    payload.denoise = { luminance: d.denoiseLuminance, color: d.denoiseColor }
  return payload
}

/** Reads all edits, because the steps are separate in them. */
export function detailFromPayload(payload: any): QuickFixDetailState {
  const { sharpen, texture, defringe, clarity, dehaze, denoise } = payload
  const defaults = DETAIL_DEFAULTS
  return {
    sharpenAmount: sanitizeNumber(sharpen?.amount, defaults.sharpenAmount),
    sharpenRadius: sanitizeNumber(sharpen?.radius, defaults.sharpenRadius),
    sharpenThreshold: sanitizeNumber(sharpen?.threshold, defaults.sharpenThreshold),
    sharpenMasking: sanitizeNumber(sharpen?.masking, defaults.sharpenMasking),
    texture: sanitizeNumber(texture?.amount, defaults.texture),
    clarity: sanitizeNumber(clarity?.amount, defaults.clarity),
    dehaze: sanitizeNumber(dehaze?.amount, defaults.dehaze),
    denoiseLuminance: sanitizeNumber(denoise?.luminance, defaults.denoiseLuminance),
    denoiseColor: sanitizeNumber(denoise?.color, defaults.denoiseColor),
    defringePurple: sanitizeNumber(defringe?.purple, defaults.defringePurple),
    defringeGreen: sanitizeNumber(defringe?.green, defaults.defringeGreen),
  }
}

export const grainToPayload = (state: QuickFixGrainState) =>
  grainEqual(state, GRAIN_DEFAULTS) ? {} : { grain: { ...state } }

export function grainFromPayload(payload: unknown): QuickFixGrainState {
  const data = (payload ?? {}) as any
  const defaults = GRAIN_DEFAULTS
  const next: QuickFixGrainState = {
    amount: sanitizeNumber(data.amount, defaults.amount),
    size: ['fine', 'medium', 'coarse'].includes(data.size) ? data.size : defaults.size,
  }
  if (typeof data.profile === 'string') {
    next.profile = data.profile
    if (['small', 'medium', 'large'].includes(data.format)) next.format = data.format
    for (const name of NUMBERS_OF_FILM) if (typeof data[name] === 'number') next[name] = data[name]
  }
  if (typeof data.seed === 'number') next.seed = data.seed
  return next
}

export const vignetteToPayload = (state: QuickFixVignetteState) =>
  vignetteEqual(state, VIGNETTE_DEFAULTS) ? {} : { vignette: { ...state } }

export function vignetteFromPayload(payload: unknown): QuickFixVignetteState {
  const data = (payload ?? {}) as any
  const defaults = VIGNETTE_DEFAULTS
  return {
    amount: sanitizeNumber(data.amount, defaults.amount),
    midpoint: sanitizeNumber(data.midpoint, defaults.midpoint),
    roundness: sanitizeNumber(data.roundness, defaults.roundness),
    feather: sanitizeNumber(data.feather, defaults.feather),
  }
}
