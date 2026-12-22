/**
 * The server stores what the clock of the camera showed and calls it UTC. Without
 * the zone, `new Date()` keeps exactly this time in every time zone.
 */
export function captureTime(takenAt: string | null | undefined): string | null {
  return takenAt?.replace(/(Z|[+-]\d\d:?\d\d)$/, '') || null
}
