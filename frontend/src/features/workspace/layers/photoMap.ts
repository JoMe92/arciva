import type { QuickFixCropState, QuickFixGeometryState } from '../quickFixState'
import type { Position } from './types'

/** Leads between the finished frame and the photo, both as fractions. */
export type PhotoMap = {
  toPhoto: (x: number, y: number) => Position
  toFrame: (u: number, v: number) => Position
  /** Pixels of the screen for the long edge of the photo, if the frame is this wide. */
  longEdge: (frameWidth: number) => number
  /** Fractions of the long edge for the whole width and height. */
  scale: Position
}

type Matrix = [number, number, number, number, number, number, number, number, number]

/** From the unit square to the corners top left, top right, bottom right, bottom left. */
function squareTo(corners: Position[]): Matrix {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners
  const [dx1, dx2, dx3] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3]
  const [dy1, dy2, dy3] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3]
  const det = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / det
  const h = (dx1 * dy3 - dx3 * dy1) / det
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1]
}

/** The adjugate, which is enough because only ratios matter. */
const inverse = ([a, b, c, d, e, f, g, h, i]: Matrix): Matrix => [
  e * i - f * h,
  c * h - b * i,
  b * f - c * e,
  f * g - d * i,
  a * i - c * g,
  c * d - a * f,
  d * h - e * g,
  b * g - a * h,
  a * e - b * d,
]

function project(m: Matrix, x: number, y: number): Position {
  const depth = m[6] * x + m[7] * y + m[8]
  return [(m[0] * x + m[1] * y + m[2]) / depth, (m[3] * x + m[4] * y + m[5]) / depth]
}

function visibleRect({ rect, aspectRatio }: QuickFixCropState, ratio: number) {
  if (rect) return rect
  if (!aspectRatio || Math.abs(aspectRatio - ratio) < 1e-3)
    return { x: 0, y: 0, width: 1, height: 1 }
  const width = Math.min(1, aspectRatio / ratio)
  const height = Math.min(1, ratio / aspectRatio)
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height }
}

/**
 * The same steps as `SourceMap` of the renderer: crop, rotation, perspective, flips and
 * lens distortion. `ratio` is that of the whole photo.
 */
export function createPhotoMap(
  crop: QuickFixCropState,
  geometry: QuickFixGeometryState,
  ratio: number
): PhotoMap {
  const rect = visibleRect(crop, ratio)
  const angle = (-crop.rotation * Math.PI) / 180
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const turn = (x: number, y: number, s: number): Position => {
    const [dx, dy] = [(x - 0.5) * ratio, y - 0.5]
    return [(dx * cos + dy * s) / ratio + 0.5, -dx * s + dy * cos + 0.5]
  }
  const v = 0.25 * Math.max(-1, Math.min(1, geometry.vertical))
  const h = 0.25 * Math.max(-1, Math.min(1, geometry.horizontal))
  const perspective =
    v || h
      ? squareTo([
          [v, h],
          [1 - v, -h],
          [1 + v, 1 + h],
          [-v, 1 - h],
        ])
      : null
  const back = perspective && inverse(perspective)
  const { flipHorizontal, flipVertical, distortionK1: k1, distortionK2: k2 } = geometry
  const flip = ([x, y]: Position): Position => [
    flipHorizontal ? 1 - x : x,
    flipVertical ? 1 - y : y,
  ]
  const bend = (r2: number) => 1 + k1 * r2 + k2 * r2 * r2

  const long = Math.max(ratio, 1)
  return {
    toPhoto: (x, y) => {
      let point = turn(rect.x + x * rect.width, rect.y + y * rect.height, sin)
      if (perspective) point = project(perspective, ...point)
      const [dx, dy] = flip(point).map((value) => value - 0.5)
      const factor = bend(dx * dx + dy * dy)
      return [0.5 + dx * factor, 0.5 + dy * factor]
    },
    toFrame: (u, w) => {
      const [dx, dy] = [u - 0.5, w - 0.5]
      let factor = 1
      if (k1 || k2) {
        const r2 = dx * dx + dy * dy
        for (let step = 0; step < 30; step++)
          factor = 0.5 * (factor + 1 / Math.max(0.1, bend(r2 * factor * factor)))
      }
      let point = flip([0.5 + dx * factor, 0.5 + dy * factor])
      if (back) point = project(back, ...point)
      const [x, y] = turn(...point, -sin)
      return [(x - rect.x) / rect.width, (y - rect.y) / rect.height]
    },
    longEdge: (frameWidth) => ((frameWidth / rect.width) * long) / ratio,
    scale: [ratio / long, 1 / long],
  }
}
