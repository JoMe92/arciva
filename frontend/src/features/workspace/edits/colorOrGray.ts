import { isServerOld } from '../../../shared/api/oldServer'
import {
  COLOR_GRADING_DEFAULTS,
  HSL_DEFAULTS,
  hslEqual,
  SPLIT_TONING_DEFAULTS,
  splitToningEqual,
  type ColorsOnly,
  type Toning,
} from './color'
import type { QuickFixState } from './types'
import { deepEqual } from './values'

/**
 * Color, or black and white. What changes colors comes before the conversion, so it would still
 * change the grays, although its tools are hidden: without any saturation, the mix of the eight
 * colors would do nothing. So it is set aside, and comes back with the colors. The wheels act on
 * both sides, and each side keeps its own: what tones the grays must not color the photo.
 */

type Edited = Pick<
  QuickFixState,
  'color' | 'hsl' | 'pointColors' | 'blackWhite' | 'colorGrading' | 'splitToning'
>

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

/** Only what differs from no toning, so that most photos save nothing of it. */
const changedToning = ({ colorGrading, splitToning }: Toning): Partial<Toning> => ({
  ...(deepEqual(colorGrading, COLOR_GRADING_DEFAULTS) ? {} : { colorGrading }),
  ...(splitToningEqual(splitToning, SPLIT_TONING_DEFAULTS) ? {} : { splitToning }),
})

/** Switches a photo or a layer. The other side keeps its values. */
export function showInBlackWhite<T extends Edited>(state: T, enabled: boolean): T {
  const { aside, ...mix } = state.blackWhite
  // An older server would lose what waits here. As in the app before, all values stay in use then.
  if (isServerOld() && !aside) return { ...state, blackWhite: { ...mix, enabled } }
  const colors = together(colorsOf(state), aside)
  const waiting: Partial<Toning> = {
    ...(aside?.colorGrading && { colorGrading: aside.colorGrading }),
    ...(aside?.splitToning && { splitToning: aside.splitToning }),
  }
  const switched = mix.enabled !== enabled
  const toning = switched ? changedToning(state) : waiting
  const next = {
    ...withColors(state, enabled ? NONE : colors),
    ...(switched && {
      colorGrading: waiting.colorGrading ?? COLOR_GRADING_DEFAULTS,
      splitToning: waiting.splitToning ?? SPLIT_TONING_DEFAULTS,
    }),
  }
  const kept = enabled ? colors : NONE
  const isEmpty = isNone(kept) && !Object.keys(toning).length
  return {
    ...next,
    blackWhite: { ...mix, enabled, ...(isEmpty ? {} : { aside: { ...kept, ...toning } }) },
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
