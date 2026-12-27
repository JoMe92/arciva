import { HSL_DEFAULTS, hslEqual, type ColorsOnly } from './color'
import type { QuickFixState } from './types'

/**
 * Color, or black and white. What changes colors comes before the conversion, so it would still
 * change the grays, although its tools are hidden: without any saturation, the mix of the eight
 * colors would do nothing. So it is set aside, and comes back with the colors.
 */

type Edited = Pick<QuickFixState, 'color' | 'hsl' | 'pointColors' | 'blackWhite'>

const NONE: ColorsOnly = { saturation: 0, vibrance: 0, hsl: HSL_DEFAULTS, pointColors: [] }

const colorsOf = ({ color, hsl, pointColors }: Edited): ColorsOnly => ({
  saturation: color.saturation,
  vibrance: color.vibrance,
  hsl,
  pointColors,
})

const isNone = ({ saturation, vibrance, hsl, pointColors }: ColorsOnly) =>
  Math.abs(saturation) < 1e-3 &&
  Math.abs(vibrance) < 1e-3 &&
  hslEqual(hsl, HSL_DEFAULTS) &&
  !pointColors.length

/** What was changed last counts, and the rest is as it was set aside. */
const together = (now: ColorsOnly, aside: ColorsOnly = NONE): ColorsOnly => ({
  saturation: now.saturation || aside.saturation,
  vibrance: now.vibrance || aside.vibrance,
  hsl: hslEqual(now.hsl, HSL_DEFAULTS) ? aside.hsl : now.hsl,
  pointColors: now.pointColors.length ? now.pointColors : aside.pointColors,
})

const withColors = <T extends Edited>(state: T, colors: ColorsOnly): T => ({
  ...state,
  color: { ...state.color, saturation: colors.saturation, vibrance: colors.vibrance },
  hsl: colors.hsl,
  pointColors: colors.pointColors,
})

/** Switches a photo or a layer. The other side keeps its values. */
export function showInBlackWhite<T extends Edited>(state: T, enabled: boolean): T {
  const { aside, ...mix } = state.blackWhite
  const colors = together(colorsOf(state), aside)
  if (!enabled) return { ...withColors(state, colors), blackWhite: { ...mix, enabled } }
  return {
    ...withColors(state, NONE),
    blackWhite: { ...mix, enabled, ...(isNone(colors) ? {} : { aside: colors }) },
  }
}

/** Whether hidden values change the grays. Only photos that had both before can have that. */
export const colorsChangeGrays = (state: Edited) =>
  state.blackWhite.enabled && !isNone(colorsOf(state))

/** The mix of `from`, and what `state` itself has set aside. */
export function withMixOf<T extends Edited>(state: T, from: Edited): T {
  const { enabled } = from.blackWhite
  const next = state.blackWhite.enabled === enabled ? state : showInBlackWhite(state, enabled)
  const blackWhite = { ...from.blackWhite, aside: next.blackWhite.aside }
  if (!blackWhite.aside) delete blackWhite.aside
  return { ...next, blackWhite }
}
