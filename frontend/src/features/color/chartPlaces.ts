import type { Corners, Place } from '../../shared/api/colorProfiles'

const COLUMNS = 6
const ROWS = 4

/** The projection of a square with the sides 1 to four corners. */
function projection([a, b, c, d]: Corners): (x: number, y: number) => Place {
  const [dx1, dy1] = [b[0] - c[0], b[1] - c[1]]
  const [dx2, dy2] = [d[0] - c[0], d[1] - c[1]]
  const [sx, sy] = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]]
  const area = dx1 * dy2 - dx2 * dy1 || 1e-9
  const g = (sx * dy2 - dx2 * sy) / area
  const h = (dx1 * sy - sx * dy1) / area
  return (x, y) => {
    const w = g * x + h * y + 1
    return [
      ((b[0] - a[0] + g * b[0]) * x + (d[0] - a[0] + h * d[0]) * y + a[0]) / w,
      ((b[1] - a[1] + g * b[1]) * x + (d[1] - a[1] + h * d[1]) * y + a[1]) / w,
    ]
  }
}

/** The middle of each patch, from dark skin to black. */
export function gridPlaces(corners: Corners): Place[] {
  const at = projection(corners)
  return Array.from({ length: COLUMNS * ROWS }, (_, patch) =>
    at(((patch % COLUMNS) + 0.5) / COLUMNS, (Math.floor(patch / COLUMNS) + 0.5) / ROWS)
  )
}

/** Goes clockwise around its middle, as the server cannot use anything else. */
function isUsable(corners: Corners): boolean {
  return corners.every((corner, index) => {
    const next = corners[(index + 1) % 4]
    const after = corners[(index + 2) % 4]
    return (
      (next[0] - corner[0]) * (after[1] - next[1]) - (next[1] - corner[1]) * (after[0] - next[0]) >
      1e-6
    )
  })
}

export function moveCorner(corners: Corners, index: number, to: Place): Corners {
  const inside = to.map((value) => Math.min(1, Math.max(0, value))) as Place
  const next = corners.map((corner, other) => (other === index ? inside : corner)) as Corners
  return isUsable(next) ? next : corners
}

/** In the middle of the photo, for a chart that was not found. */
export const DEFAULT_CORNERS: Corners = [
  [0.3, 0.35],
  [0.7, 0.35],
  [0.7, 0.65],
  [0.3, 0.65],
]

/** The same place for a chart that lies on its head or on its side in the photo. */
export const turnCorners = (corners: Corners): Corners => [
  corners[1],
  corners[2],
  corners[3],
  corners[0],
]
