import { fitFrame } from '../cropUtils'
import type { QuickFixCropState, QuickFixGeometryState } from '../quickFixState'
import type { CropRect } from '../types'
import { createPhotoMap } from './photoMap'
import type { Position } from './types'

/** A line along an edge in the photo, as fractions of the photo without geometry and crop. */
export type Guide = { from: Position; to: Position; upright: boolean }
export type Framing = { crop: QuickFixCropState; geometry: QuickFixGeometryState }

/** Two of each kind say all there is to say about the perspective. */
export const MAX_GUIDES = 4
const MAX_ANGLE = 45
const FULL: CropRect = { x: 0, y: 0, width: 1, height: 1 }
/** Prefers a small correction if the lines leave a choice. */
const EFFORT = 1e-3

const limit = (value: number, most: number) => Math.max(-most, Math.min(value, most))
const round = (value: number, digits: number) => Number(value.toFixed(digits))

/** The whole photo, turned and corrected, but not cropped. */
export const uncropped = (crop: QuickFixCropState): QuickFixCropState => ({
  rotation: crop.rotation,
  aspectRatio: null,
  rect: null,
})

/** Solves a small system of equations in place. Null if there is no single answer. */
function solve(rows: number[][]): number[] | null {
  const size = rows.length
  for (let at = 0; at < size; at++) {
    const pivot = rows.reduce(
      (best, row, index) =>
        index >= at && Math.abs(row[at]) > Math.abs(rows[best][at]) ? index : best,
      at
    )
    if (Math.abs(rows[pivot][at]) < 1e-12) return null
    ;[rows[at], rows[pivot]] = [rows[pivot], rows[at]]
    for (let other = 0; other < size; other++) {
      if (other === at) continue
      const factor = rows[other][at] / rows[at][at]
      for (let column = at; column <= size; column++)
        rows[other][column] -= factor * rows[at][column]
    }
  }
  return rows.map((row, at) => row[size] / row[at])
}

/** The crop, made smaller until it shows nothing beside the photo. */
export function cropInside(
  crop: QuickFixCropState,
  geometry: QuickFixGeometryState,
  ratio: number
): QuickFixCropState {
  // First the corners that turning leaves, then those of the perspective.
  const wanted = fitFrame(crop.rect ?? FULL, 0 - crop.rotation, ratio)
  const { toPhoto } = createPhotoMap(uncropped(crop), geometry, ratio)
  const scaled = (scale: number): CropRect => ({
    x: 0.5 + (wanted.x - 0.5) * scale,
    y: 0.5 + (wanted.y - 0.5) * scale,
    width: wanted.width * scale,
    height: wanted.height * scale,
  })
  const shows = ({ x, y, width, height }: CropRect) =>
    [0, 0.5, 1].every((across) =>
      [0, 0.5, 1].every((down) =>
        toPhoto(x + across * width, y + down * height).every(
          (value) => value > -1e-4 && value < 1 + 1e-4
        )
      )
    )
  let scale = 1
  if (!shows(wanted)) {
    let [low, high] = [0, 1]
    for (let step = 0; step < 20; step++) {
      const middle = (low + high) / 2
      if (shows(scaled(middle))) low = middle
      else high = middle
    }
    scale = low
  }
  const rect = scaled(scale)
  if (!crop.rect && !crop.aspectRatio && !crop.rotation && rect.width > 0.999) return crop
  return {
    ...crop,
    rect: {
      x: round(rect.x, 5),
      y: round(rect.y, 5),
      width: round(rect.width, 5),
      height: round(rect.height, 5),
    },
  }
}

/**
 * Turns the photo so that the lines are upright or level. One line only turns it, two of a
 * kind correct the perspective as well. `ratio` is that of the whole photo.
 */
export function alignWithGuides(guides: Guide[], start: Framing, ratio: number): Framing {
  if (!guides.length) return start
  const uprights = guides.filter(({ upright }) => upright).length
  const levels = guides.length - uprights
  const vertical = uprights > 1 || (uprights === 1 && levels > 1)
  const horizontal = levels > 1 || (levels === 1 && uprights > 1)

  // Turning counts in units that weigh as much as those of the perspective.
  const framingOf = ([turn, v, h]: number[]): Framing => ({
    crop: { ...start.crop, rotation: turn * MAX_ANGLE },
    geometry: { ...start.geometry, vertical: v, horizontal: h },
  })
  const free = [true, vertical, horizontal].flatMap((used, at) => (used ? at : []))
  const errors = (values: number[]) => {
    const { crop, geometry } = framingOf(values)
    const { toFrame } = createPhotoMap(uncropped(crop), geometry, ratio)
    const slants = guides.map(({ from, to, upright }) => {
      const [a, b] = [toFrame(...from), toFrame(...to)]
      const [dx, dy] = [(b[0] - a[0]) * ratio, b[1] - a[1]]
      return (upright ? dx : dy) / (Math.hypot(dx, dy) || 1)
    })
    return [...slants, ...free.slice(1).map((at) => EFFORT * values[at])]
  }
  const costOf = (values: number[]) => errors(values).reduce((sum, value) => sum + value ** 2, 0)

  let values = [start.crop.rotation / MAX_ANGLE, start.geometry.vertical, start.geometry.horizontal]
  let cost = costOf(values)
  let damping = 1e-3
  for (let step = 0; step < 40; step++) {
    const now = errors(values)
    const slopes = free.map((at) => {
      const moved = values.map((value, index) => (index === at ? value + 1e-5 : value))
      return errors(moved).map((value, index) => (value - now[index]) / 1e-5)
    })
    const change = solve(
      slopes.map((slope, row) => [
        ...slopes.map(
          (other, column) =>
            slope.reduce((sum, value, index) => sum + value * other[index], 0) +
            (row === column ? damping : 0)
        ),
        -slope.reduce((sum, value, index) => sum + value * now[index], 0),
      ])
    )
    if (!change) break
    const next = values.map((value, at) =>
      free.includes(at) ? limit(value + change[free.indexOf(at)], 1) : value
    )
    const nextCost = costOf(next)
    if (nextCost < cost) {
      const settled = cost - nextCost < 1e-14
      ;[values, cost] = [next, nextCost]
      damping /= 5
      if (settled) break
    } else {
      damping *= 5
      if (damping > 1e6) break
    }
  }
  const { crop, geometry } = framingOf(values)
  const rounded: Framing = {
    crop: { ...crop, rotation: round(crop.rotation, 2) + 0 },
    geometry: {
      ...geometry,
      vertical: round(geometry.vertical, 4) + 0,
      horizontal: round(geometry.horizontal, 4) + 0,
    },
  }
  return { ...rounded, crop: cropInside(rounded.crop, rounded.geometry, ratio) }
}

/** A line as it lies on the screen says itself what it should become. */
export const isUpright = (width: number, height: number) => Math.abs(height) >= Math.abs(width)
