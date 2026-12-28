import type { QuickFixAdjustments } from '../worker/client'

const STEPS = 20
const inSteps = (value: number) => Math.round(value * STEPS) / STEPS

/**
 * The grain of a film while its slider moves. Each size and each roughness needs a pattern of its
 * own, which takes far longer than to put it on the photo. In steps of 5 %, most movements find the
 * one that is there. Once the slider rests, the photo is drawn with the exact values.
 */
export function withGrainInSteps(adjustments: QuickFixAdjustments): QuickFixAdjustments {
  const grain = adjustments.grain as
    { profile?: string; scale?: number; roughness?: number } | undefined
  if (!grain?.profile) return adjustments
  const { scale, roughness, ...rest } = grain
  const stepped = {
    ...rest,
    ...(scale !== undefined && { scale: inSteps(scale) }),
    ...(roughness !== undefined && { roughness: inSteps(roughness) }),
  }
  return { ...adjustments, grain: stepped } as QuickFixAdjustments
}
