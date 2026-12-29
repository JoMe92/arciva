import type { GalleryComment } from '../../shared/api/galleries'
import type { Shape } from '../../visitor/api'
import { cropFromPayload, geometryFromPayload } from './edits/crop'
import { createPhotoMap, type PhotoMap } from './layers/photoMap'
import type { Position } from './layers/types'

/** First place of a line inside the crop, even if both ends are outside. */
function visibleStart(points: Position[]): Position | null {
  for (let i = 0; i < points.length; i++) {
    const start = points[i]
    if (start.every((v) => v >= 0 && v <= 1)) return start
    const end = points[i + 1]
    if (!end) break
    let enter = 0
    let leave = 1
    for (const axis of [0, 1]) {
      const a = start[axis]
      const delta = end[axis] - a
      if (delta === 0) {
        if (a < 0 || a > 1) leave = -1
        continue
      }
      const low = -a / delta
      const high = (1 - a) / delta
      enter = Math.max(enter, Math.min(low, high))
      leave = Math.min(leave, Math.max(low, high))
    }
    if (enter <= leave)
      return [start[0] + enter * (end[0] - start[0]), start[1] + enter * (end[1] - start[1])]
  }
  return null
}

/** The gallery copy and the editor can have different crops, perspectives and turns. */
export function clientMark(
  shape: Shape,
  frame: NonNullable<GalleryComment['frame']>,
  current: PhotoMap,
  ratio: number,
  turn: number
): { shape: Shape; anchor: Position } | null {
  const turns = (turn - frame.turn + 4) % 4
  const shared = createPhotoMap(
    cropFromPayload(frame.crop),
    geometryFromPayload(frame),
    turns % 2 ? 1 / ratio : ratio
  )
  const move = ([u, v]: Position): Position => {
    let [x, y] = shared.toPhoto(u, v)
    for (let i = 0; i < turns; i++) [x, y] = [1 - y, x]
    return current.toFrame(x, y)
  }

  // A rectangular area need no longer be a rectangle after straightening the photo.
  const area = shape.kind === 'area'
  const [[x, y], [u, v] = [0, 0]] = shape.points
  const outline: Position[] = area
    ? [
        [x, y],
        [u, y],
        [u, v],
        [x, v],
        [x, y],
      ]
    : shape.points
  const points = outline.map(move)
  if (points.some((point) => !point.every(Number.isFinite))) return null
  let anchor = visibleStart(points)
  // The new crop can lie entirely inside the marked area.
  if (!anchor && area) {
    const [a, b] = current.toPhoto(0.5, 0.5)
    let original: Position = [a, b]
    for (let i = 0; i < turns; i++) original = [original[1], 1 - original[0]]
    const [cx, cy] = shared.toFrame(...original)
    if ((cx - x) * (cx - u) <= 0 && (cy - y) * (cy - v) <= 0) anchor = [0.5, 0.5]
  }
  return anchor ? { shape: { kind: area ? 'line' : shape.kind, points }, anchor } : null
}
