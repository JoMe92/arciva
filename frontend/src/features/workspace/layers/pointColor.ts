import {
  createDefaultQuickFixState,
  focusLayer,
  renderedPayload,
  type QuickFixState,
} from '../quickFixState'
import type { QuickFixAdjustments } from '../worker/client'
import type { ToneTarget } from './pickTone'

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

/** What the renderer does to a color before it applies the point colors. */
const EARLIER = ['exposure', 'color', 'levels', 'curves', 'hsl'] as const
type Earlier = Pick<QuickFixState, (typeof EARLIER)[number]>
/** What it does after them and before the layers. The effects depend on more than a color. */
const LATER = ['pointColors', 'blackWhite', 'colorGrading', 'splitToning'] as const

/**
 * What happens to a color before the levels or a curve get it. Saturation comes after them, and the
 * channels work one after another: all together, then a single one, and the light at the end.
 */
function beforeTone(state: Earlier, { group, channel }: ToneTarget): Earlier {
  const { color, levels, curves, hsl } = createDefaultQuickFixState()
  const start: Earlier = {
    exposure: state.exposure,
    color: { ...state.color, saturation: color.saturation, vibrance: color.vibrance },
    levels,
    curves,
    hsl,
  }
  if (group === 'levels')
    return channel === 'master'
      ? start
      : { ...start, levels: { ...levels, master: state.levels.master } }
  if (channel === 'master') return { ...start, levels: state.levels }
  return {
    ...start,
    levels: state.levels,
    curves:
      channel === 'luminance'
        ? { ...state.curves, luminance: curves.luminance }
        : { ...curves, master: state.curves.master },
  }
}

function only(state: QuickFixState, groups: readonly (keyof QuickFixState)[]) {
  const chosen = Object.fromEntries(groups.map((group) => [group, state[group]]))
  return renderedPayload({ ...createDefaultQuickFixState(), ...chosen })
}

/**
 * What happens to a color before the point colors, or before the levels or a curve get it. Lower
 * layers may change the place as well, but whether they do depends on their masks.
 */
export function stepsBefore(
  tool: 'pointColors' | ToneTarget,
  state: QuickFixState,
  layerId: string | null
): QuickFixAdjustments[] {
  const onLayer = state.layers.some(({ id }) => id === layerId)
  const own = focusLayer(state, layerId)
  const earlier = tool === 'pointColors' ? own : { ...own, ...beforeTone(own, tool) }
  const steps = onLayer
    ? [only(state, [...EARLIER, ...LATER]), only(earlier, EARLIER)]
    : [only(earlier, EARLIER)]
  return steps.filter(Boolean)
}
