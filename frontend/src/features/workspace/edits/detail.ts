import { sanitizeNumber } from './values'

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
  size: 'fine' | 'medium' | 'coarse'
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

export const grainEqual = (a: QuickFixGrainState, b: QuickFixGrainState) =>
  Math.abs(a.amount - b.amount) < 1e-3 && a.size === b.size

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
  return {
    amount: sanitizeNumber(data.amount, defaults.amount),
    size: ['fine', 'medium', 'coarse'].includes(data.size) ? data.size : defaults.size,
  }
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
