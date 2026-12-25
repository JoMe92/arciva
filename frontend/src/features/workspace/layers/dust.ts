import type { FoundDust } from '../../../shared/api/editTools'
import type { QuickFixState } from '../quickFixState'
import { colorAt } from './photoPixels'
import type { Position, Repair, RetouchStep, Stroke } from './types'

/** The server takes no more. */
const MAX_STEPS = 500
/** How certain the server has to be at both ends of the slider. */
const [STRICT, OPEN] = [0.75, 0.25]
export const DEFAULT_SENSITIVITY = 0.5

export const isDust = (step: RetouchStep): step is Repair => step.type !== 'patch' && !!step.dust

/** The middle of what a repair covers. */
export function middleOf(step: RetouchStep): Position {
  if (step.type === 'patch') {
    const [x, y, width, height] = step.rect
    return [x + width / 2, y + height / 2]
  }
  const points = step.strokes.flatMap((stroke) => stroke.points)
  const middle = (from: number): number => {
    const values = points.filter((_, index) => index % 2 === from)
    return (Math.min(...values) + Math.max(...values)) / 2
  }
  return [middle(0), middle(1)]
}

/** If a place lies in what the user has repaired already. `ratio` is width by height. */
function isRepaired([x, y]: Position, step: RetouchStep, ratio: number): boolean {
  if (step.type === 'patch') {
    const [left, top, width, height] = step.rect
    return x >= left && y >= top && x <= left + width && y <= top + height
  }
  const [width, height] = ratio >= 1 ? [1, 1 / ratio] : [ratio, 1]
  return step.strokes.some(({ points, radius }) => {
    for (let at = 0; at < points.length; at += 2) {
      // From this point of the line to the next one, or only the point itself.
      const [fromX, fromY] = [points[at] * width, points[at + 1] * height]
      const alongX = (points[at + 2] ?? points[at]) * width - fromX
      const alongY = (points[at + 3] ?? points[at + 1]) * height - fromY
      const length = alongX ** 2 + alongY ** 2
      const [dx, dy] = [x * width - fromX, y * height - fromY]
      const share = length ? Math.min(1, Math.max(0, (dx * alongX + dy * alongY) / length)) : 0
      if (Math.hypot(dx - share * alongX, dy - share * alongY) <= radius) return true
    }
    return false
  })
}

/**
 * The state with repairs for all spots that are certain enough, instead of those for dust
 * that it had. What the user has repaired stays.
 */
export function coverDust(
  state: QuickFixState,
  spots: FoundDust[],
  sensitivity: number,
  ratio: number
): QuickFixState {
  const own = state.retouch.filter((step) => !isDust(step))
  const least = STRICT + (OPEN - STRICT) * sensitivity
  const covers = spots
    .filter(
      ({ confidence, repair }) =>
        confidence >= least && !own.some((step) => isRepaired(middleOf(repair), step, ratio))
    )
    .map(({ repair }) => repair)
  return { ...state, retouch: [...own, ...covers.slice(0, Math.max(0, MAX_STEPS - own.length))] }
}

/**
 * From what is painted to a place without dust, or `offset` if it leads to one already.
 * Otherwise a repair would copy one spot over another.
 */
export function avoidDust(
  stroke: Stroke,
  offset: Position,
  spots: FoundDust[],
  photo: ImageData
): Position {
  const long = Math.max(photo.width, photo.height)
  const [width, height] = [photo.width / long, photo.height / long]
  const points = stroke.points.flatMap((x, at): Position[] =>
    at % 2 ? [] : [[x, stroke.points[at + 1]]]
  )
  const moved = ([dx, dy]: Position) => points.map(([x, y]): Position => [x + dx, y + dy])
  const isClean = (to: Position) =>
    moved(to).every(([x, y]) =>
      spots.every(({ repair }) => {
        const [dustX, dustY] = middleOf(repair)
        const distance = Math.hypot((x - dustX) * width, (y - dustY) * height)
        return distance > stroke.radius + repair.strokes[0].radius
      })
    )
  if (isClean(offset)) return offset

  const inside = (to: Position) =>
    moved(to).every(
      ([x, y]) =>
        Math.min(x * width, y * height, (1 - x) * width, (1 - y) * height) > 1.3 * stroke.radius
    )
  const around = Array.from({ length: 12 }, (_, at): Position => {
    const angle = (at / 12) * 2 * Math.PI
    const reach = 1.2 * stroke.radius
    return [(reach * Math.cos(angle)) / width, (reach * Math.sin(angle)) / height]
  })
  /** How much the edges of both places differ. */
  const difference = (to: Position) =>
    points
      .flatMap(([x, y]) => around.map(([dx, dy]): Position => [x + dx, y + dy]))
      .filter((place) => place.every((share) => share >= 0 && share < 1))
      .reduce((sum, [x, y]) => {
        const there = colorAt(photo, [x + to[0], y + to[1]])
        return sum + colorAt(photo, [x, y]).reduce((all, c, at) => all + (c - there[at]) ** 2, 0)
      }, 0)
  const xs = points.map(([x]) => x * width)
  const ys = points.map(([, y]) => y * height)
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  const places = [2.2, 3, 4, 5.5, 7.5].flatMap((reach) =>
    Array.from({ length: 16 }, (_, at): Position => {
      const angle = (at / 16) * 2 * Math.PI
      const far = size + reach * stroke.radius
      return [(far * Math.cos(angle)) / width, (far * Math.sin(angle)) / height]
    })
  )
  const rated = places
    .filter((to) => inside(to) && isClean(to))
    .map((to) => ({ to, by: difference(to) }))
    .sort((a, b) => a.by - b.by)
  return rated[0]?.to ?? offset
}
