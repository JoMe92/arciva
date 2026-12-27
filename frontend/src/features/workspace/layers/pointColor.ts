import {
  createDefaultQuickFixState,
  focusLayer,
  renderedPayload,
  type QuickFixState,
} from '../quickFixState'
import type { QuickFixAdjustments } from '../worker/client'

/** Hue from 0 to 360, the others from 0 to 1, as the renderer calculates them. */
export function hslOf([r, g, b]: [number, number, number]) {
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
  const delta = max - min
  const luminance = (max + min) / 2
  if (!delta) return { hue: 0, saturation: 0, luminance }
  const sector = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return {
    hue: ((sector + 6) % 6) * 60,
    saturation: delta / (1 - Math.abs(2 * luminance - 1)),
    luminance,
  }
}

/** What the renderer does to a color, one after the other, up to the point colors. */
const EARLIER = ['exposure', 'color', 'levels', 'curves', 'hsl'] as const
type Earlier = (typeof EARLIER)[number]
/** What it does after them and before the layers. The effects depend on more than a color. */
const LATER = ['pointColors', 'blackWhite', 'colorGrading', 'splitToning'] as const

function only(state: QuickFixState, groups: readonly (keyof QuickFixState)[]) {
  const chosen = Object.fromEntries(groups.map((group) => [group, state[group]]))
  return renderedPayload({ ...createDefaultQuickFixState(), ...chosen })
}

/**
 * What happens to a color before a tool gets it. Lower layers may change the place as well,
 * but whether they do depends on their masks.
 */
export function stepsBefore(
  tool: Earlier | 'pointColors',
  state: QuickFixState,
  layerId: string | null
): QuickFixAdjustments[] {
  const earlier = tool === 'pointColors' ? EARLIER : EARLIER.slice(0, EARLIER.indexOf(tool))
  const onLayer = state.layers.some(({ id }) => id === layerId)
  const steps = onLayer
    ? [only(state, [...EARLIER, ...LATER]), only(focusLayer(state, layerId), earlier)]
    : [only(state, earlier)]
  return steps.filter(Boolean)
}
