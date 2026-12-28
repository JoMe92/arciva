import type { PhotoMap } from './photoMap'
import type { Stroke } from './types'

export type BrushSettings = {
  /** From 0 to 1, see `brushRadius`. */
  size: number
  softness: number
  opacity: number
}

const [SMALLEST, LARGEST] = [0.002, 0.2]
/** The server takes 8000 numbers. */
const MAX_NUMBERS = 7000

/** Fraction of the long edge. Small brushes need finer steps than large ones. */
export const brushRadius = (size: number) => SMALLEST * (LARGEST / SMALLEST) ** size

/** The opposite of `brushRadius`. */
export const brushSize = (radius: number) =>
  Math.max(0, Math.min(Math.log(radius / SMALLEST) / Math.log(LARGEST / SMALLEST), 1))

const rounded = (value: number) => Math.round(value * 1e5) / 1e5

export function startStroke(
  { size, softness, opacity }: BrushSettings,
  erase: boolean,
  [u, v]: [number, number]
): Stroke {
  const points = [rounded(u), rounded(v)]
  return { points, radius: rounded(brushRadius(size)), hardness: 1 - softness, opacity, erase }
}

/**
 * How strong a pen paints: a normal pressure is full strength. Null for a mouse and a finger, and
 * for a pen that says nothing about it.
 */
export const penStrength = ({
  pointerType,
  pressure,
}: {
  pointerType: string
  pressure: number
}) => (pointerType === 'pen' && pressure > 0 ? Math.min(1, 2 * pressure) : null)

/** A stroke has one strength: that of the hardest press. */
export function pressStroke(stroke: Stroke, opacity: number): Stroke {
  const next = Math.round(opacity * 100) / 100
  return next > stroke.opacity ? { ...stroke, opacity: next } : stroke
}

/** The same stroke if the brush hardly moved. */
export function extendStroke(stroke: Stroke, [u, v]: [number, number], map: PhotoMap): Stroke {
  const [lastU, lastV] = stroke.points.slice(-2)
  const distance = Math.hypot((u - lastU) * map.scale[0], (v - lastV) * map.scale[1])
  if (distance < Math.max(0.0008, stroke.radius * 0.12)) return stroke
  if (stroke.points.length >= MAX_NUMBERS) return stroke
  return { ...stroke, points: [...stroke.points, rounded(u), rounded(v)] }
}

/** The path of a stroke in a frame of this size, for an SVG. */
export function strokePath(points: number[], map: PhotoMap, width: number, height: number) {
  const parts: string[] = []
  for (let at = 0; at < points.length; at += 2) {
    const [x, y] = map.toFrame(points[at], points[at + 1])
    parts.push(`${(x * width).toFixed(1)} ${(y * height).toFixed(1)}`)
  }
  // A line without length is a dot.
  return `M${parts.length === 1 ? [...parts, ...parts].join('L') : parts.join('L')}`
}
