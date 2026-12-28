import { createMonotoneSpline } from '../components/SplineUtils'
import type {
  CurvePoint,
  LevelChannel,
  QuickFixCurvesState,
  QuickFixLevelsState,
} from '../quickFixState'

type Color = [number, number, number]
export type CurveChannel = Exclude<keyof QuickFixCurvesState, 'intensity'>
/** What a place in the photo is chosen for. */
export type ToneTarget =
  | { group: 'levels'; channel: LevelChannel; end: 'black' | 'white' }
  | { group: 'curves'; channel: CurveChannel }

/** Which point of a curve belongs to the place that was chosen last. */
export type PickedTone = { channel: CurveChannel; tone: number }

/** Black always stays a little below white. */
export const LEVEL_GAP = 0.02
/** Two points at the same place would make the curve jump. */
export const NEAR = 0.02
const PLACES = { red: 0, green: 1, blue: 2 } as const

/** How bright a color is in a channel. All channels together have the brightness we see. */
export const toneIn = (channel: LevelChannel | CurveChannel, color: Color) =>
  channel === 'master' || channel === 'luminance'
    ? 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]
    : color[PLACES[channel]]

export function withLevelEnd(
  levels: QuickFixLevelsState,
  { channel, end }: Extract<ToneTarget, { group: 'levels' }>,
  tone: number
): QuickFixLevelsState {
  const range = levels[channel]
  const value =
    end === 'black'
      ? Math.max(0, Math.min(tone, range.white - LEVEL_GAP))
      : Math.min(1, Math.max(tone, range.black + LEVEL_GAP))
  return { ...levels, [channel]: { ...range, [end]: Number(value.toFixed(4)) } }
}

/** A point on the line, so that the photo does not change before it is moved. */
export function withCurvePoint(points: CurvePoint[], tone: number): CurvePoint[] {
  const sorted = [...points].sort((a, b) => a.x - b.x)
  if (sorted.some(({ x }) => Math.abs(x - tone) < NEAR)) return points
  const y = Number(createMonotoneSpline(sorted)(tone).toFixed(4))
  return [...sorted, { x: Number(tone.toFixed(4)), y }].sort((a, b) => a.x - b.x)
}
