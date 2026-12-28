import type { SavedValues } from './looks'
import type { QuickFixState } from './types'

/** The endings of all camera profiles without colors. */
const WITHOUT_COLORS = /-(acros|monochrome|black-white|sepia)\b/

const takesColors = ({ blackWhite, color }: SavedValues) =>
  Boolean((blackWhite as { enabled?: boolean } | undefined)?.enabled) ||
  ((color as { saturation?: number } | undefined)?.saturation ?? 0) <= -1

/** Whether these edits leave no colors. The server says the same in `film_grain.py`. */
export const isBlackWhite = ({ blackWhite, color, look, film, profile }: QuickFixState) =>
  takesColors({ blackWhite, color }) ||
  Boolean(look && look.strength >= 1 && takesColors(look.adjustments)) ||
  Boolean(film && (film.kind === 'bw' || film.saturation <= 0)) ||
  (!profile.own && WITHOUT_COLORS.test(profile.id ?? ''))

/** Colored grain would put colors into a black and white photo. */
export function withGrayGrain(state: QuickFixState): QuickFixState {
  const { grain, look } = state
  const inLook = look?.adjustments.grain as { profile?: string } | undefined
  if (!(grain.profile || inLook?.profile) || !isBlackWhite(state)) return state
  return {
    ...state,
    grain: grain.profile ? { ...grain, color: 0 } : grain,
    look: inLook?.profile
      ? { ...look!, adjustments: { ...look!.adjustments, grain: { ...inLook, color: 0 } } }
      : look,
  }
}
