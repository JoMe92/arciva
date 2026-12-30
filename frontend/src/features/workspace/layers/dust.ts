import type { FoundDust } from '../../../shared/api/editTools'
import type { QuickFixState } from '../quickFixState'
import type { Position, Repair, RetouchStep, Stroke } from './types'
import type { PhotoTool } from './useLocalEdits'

/** The server takes no more. */
const MAX_STEPS = 500
/** How certain the server has to be at both ends of the slider. */
const [STRICT, OPEN] = [0.75, 0.25]
export const DEFAULT_SENSITIVITY = 0.5

export const isRetouchTool = (tool: PhotoTool | null) =>
  tool != null && ['heal', 'clone', 'remove', 'dust'].includes(tool.type)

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

  const isInside = (to: Position) =>
    moved(to).every(
      ([x, y]) =>
        Math.min(x * width, y * height, (1 - x) * width, (1 - y) * height) > 1.3 * stroke.radius
    )
  const rate = compareWith(photo, points, stroke.radius * long)
  const xs = points.map(([x]) => x * width)
  const ys = points.map(([, y]) => y * height)
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
  let best: { to: Position; by: number } | null = null
  for (const reach of [2.2, 3, 4, 5.5, 7.5])
    for (let at = 0; at < 16; at++) {
      const angle = (at / 16) * 2 * Math.PI
      const far = size + reach * stroke.radius
      const to: Position = [(far * Math.cos(angle)) / width, (far * Math.sin(angle)) / height]
      if (!isInside(to) || !isClean(to)) continue
      // Of two that look alike, the one nearby.
      const by = rate(to) * (1 + 0.05 * reach)
      if (!best || by < best.by) best = { to, by }
    }
  return best?.to ?? offset
}

/** Rates how badly what is elsewhere would fit to `points`, with `radius` in pixels. */
function compareWith({ data, width, height }: ImageData, points: Position[], radius: number) {
  const reach = 1.3 * radius
  // Close enough together that nothing thin, such as a mast, is between them.
  const gap = Math.max(1, Math.floor(radius / 8))
  const some = points.filter((_, at) => at % Math.ceil(points.length / 8) === 0)
  const rim: Position[] = []
  const inside: Position[] = []
  for (const [u, v] of some)
    for (let dy = -reach; dy <= reach; dy += gap)
      for (let dx = -reach; dx <= reach; dx += gap) {
        const [x, y] = [u * width + dx, v * height + dy]
        const away = Math.min(...points.map(([a, b]) => Math.hypot(a * width - x, b * height - y)))
        if (away <= radius) inside.push([x, y])
        else if (away <= reach && x >= 0 && y >= 0 && x < width && y < height) rim.push([x, y])
      }
  const colorOf = (x: number, y: number) => {
    const [column, row] = [Math.floor(x), Math.floor(y)]
    const at =
      4 *
      (Math.min(height - 1, Math.max(0, row)) * width + Math.min(width - 1, Math.max(0, column)))
    return [data[at], data[at + 1], data[at + 2]]
  }
  const variance = (values: number[]) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  }
  const light = ([r, g, b]: number[]) => (r + g + b) / 3
  const here = rim.map(([x, y]) => colorOf(x, y))
  const roughness = here.length ? variance(here.map(light)) : 0
  return ([dx, dy]: Position) => {
    const [right, down] = [dx * width, dy * height]
    const edge = here.reduce((sum, color, at) => {
      const there = colorOf(rim[at][0] + right, rim[at][1] + down)
      return sum + color.reduce((all, value, c) => all + (value - there[c]) ** 2, 0)
    }, 0)
    // What stands out in there would be copied as well.
    const extra = variance(inside.map(([x, y]) => light(colorOf(x + right, y + down))))
    return edge / Math.max(1, here.length) + Math.max(0, extra - roughness) + 4
  }
}
