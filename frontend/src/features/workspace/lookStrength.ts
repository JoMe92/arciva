import { createDefaultQuickFixState, type CurvePoint, type QuickFixState } from './quickFixState'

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

/** Values for the sliders that come close to a look with this strength. */
export function atStrength(look: QuickFixState, share: number): QuickFixState {
  if (share >= 1) return look
  const plain = createDefaultQuickFixState()
  const curve = (points: CurvePoint[]) => points.map(({ x, y }) => ({ x, y: between(x, y, share) }))
  const { curves } = look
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
    blackWhite: weaker(look.blackWhite, plain.blackWhite, share),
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
    grain: { ...look.grain, amount: between(plain.grain.amount, look.grain.amount, share) },
    vignette: weaker(look.vignette, plain.vignette, share, ['midpoint', 'roundness', 'feather']),
  }
}
