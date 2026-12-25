import type { FoundDust } from '../../../shared/api/editTools'
import type { QuickFixState } from '../quickFixState'
import type { Position, Repair, RetouchStep } from './types'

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
