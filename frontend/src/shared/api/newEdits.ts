import type { ServerFeature } from './features'

/** The server keeps what `needsNewEdits` looks for. */
export const NEW_EDITS: ServerFeature = 'look-steps'

const OLD_GRAIN = ['amount', 'size']
type Part = Record<string, unknown> | null | undefined

/**
 * Whether these edits have something that Arciva 0.55 and earlier does not know: a look as a step,
 * the corners of a perspective, or a profile of grain. Such a server leaves it out without a word,
 * and answers that the edits are saved.
 */
export function needsNewEdits(adjustments: object | null | undefined): boolean {
  if (!adjustments) return false
  const { look, geometry, grain } = adjustments as Record<'look' | 'geometry' | 'grain', Part>
  return Boolean(
    look ||
    geometry?.corners ||
    geometry?.guides ||
    Object.entries(grain ?? {}).some(([name, value]) => value != null && !OLD_GRAIN.includes(name))
  )
}
