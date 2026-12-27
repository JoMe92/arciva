import {
  areQuickFixStatesEqual,
  createDefaultQuickFixState,
  withFraming,
  type CurvePoint,
  type QuickFixState,
} from './quickFixState'

export const LEAST_STRENGTH = 0.1

/** The share of the way from `from` to `to`. */
const between = (from: number, to: number, share: number) =>
  Number((from + (to - from) * share).toFixed(4))

/** Numbers move towards the unedited photo, except for `kept`, such as the hue of a tint. */
function weaker<T extends object>(look: T, plain: T, share: number, kept: (keyof T)[] = []): T {
  return Object.fromEntries(
    Object.entries(look).map(([key, value]) => {
      const start = plain[key as keyof T]
      if (kept.includes(key as keyof T)) return [key, value]
      if (typeof value === 'number') return [key, between(start as number, value, share)]
      if (value && typeof value === 'object' && !Array.isArray(value))
        return [key, weaker(value, start as object, share, kept as never[])]
      return [key, value]
    })
  ) as T
}

/** The same look with only a part of its effect. */
export function atStrength(look: QuickFixState, share: number): QuickFixState {
  if (share >= 1) return look
  const plain = createDefaultQuickFixState()
  const curve = (points: CurvePoint[]) => points.map(({ x, y }) => ({ x, y: between(x, y, share) }))
  const { curves } = look
  const { aside, ...mix } = look.blackWhite
  return {
    ...look,
    exposure: weaker(look.exposure, plain.exposure, share),
    color: weaker(look.color, plain.color, share),
    levels: weaker(look.levels, plain.levels, share),
    curves: {
      intensity: curves.intensity,
      master: curve(curves.master),
      red: curve(curves.red),
      green: curve(curves.green),
      blue: curve(curves.blue),
      luminance: curve(curves.luminance),
    },
    hsl: weaker(look.hsl, plain.hsl, share),
    pointColors: look.pointColors.map((point) => ({
      ...point,
      hueShift: between(0, point.hueShift, share),
      saturationShift: between(0, point.saturationShift, share),
      luminanceShift: between(0, point.luminanceShift, share),
      uniformity: between(0, point.uniformity, share),
    })),
    // It is on or off. What is set aside has no effect that could be weaker.
    blackWhite: { ...weaker(mix, plain.blackWhite, share), ...(aside ? { aside } : {}) },
    colorGrading: weaker(look.colorGrading, plain.colorGrading, share, [
      'hue',
      'blending',
      'balance',
    ] as never[]),
    splitToning: weaker(look.splitToning, plain.splitToning, share, [
      'shadowHue',
      'highlightHue',
      'balance',
    ]),
    detail: weaker(look.detail, plain.detail, share, [
      'sharpenRadius',
      'sharpenThreshold',
      'sharpenMasking',
    ]),
    grain: weaker(look.grain, plain.grain, share),
    vignette: weaker(look.vignette, plain.vignette, share, ['midpoint', 'roundness', 'feather']),
  }
}

type Leaf = [weak: number, full: number, now: number]

/** The first number that depends on the strength, in the half look, the look and the photo. */
function firstDifference(half: unknown, full: unknown, now: unknown): Leaf | null {
  if (typeof half === 'number' && typeof full === 'number' && typeof now === 'number')
    return Math.abs(half - full) > 5e-3 ? [half, full, now] : null
  if (!half || !full || !now || typeof half !== 'object') return null
  for (const key of Object.keys(half)) {
    const [a, b, c] = [half, full, now].map((part) => (part as Record<string, unknown>)[key])
    const found = firstDifference(a, b, c)
    if (found) return found
  }
  return null
}

/** How strong a photo has this look, or null if its edits are different ones. */
export function strengthOf(look: QuickFixState, state: QuickFixState): number | null {
  const matches = (share: number) =>
    areQuickFixStatesEqual(state, withFraming(atStrength(look, share), state))
  if (matches(1)) return 1
  const leaf = firstDifference(atStrength(look, 0.5), look, state)
  if (!leaf) return null
  const [half, full, now] = leaf
  const share = Math.round(100 * (1 - (full - now) / (2 * (full - half)))) / 100
  return share >= LEAST_STRENGTH && share < 1 && matches(share) ? share : null
}
