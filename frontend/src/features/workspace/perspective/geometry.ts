import { useSyncExternalStore } from 'react'
import type { QuickFixGeometryState } from '../edits/crop'
import type { CropRect } from '../types'

/**
 * What the renderer knows about lines, corners and the part of a photo that can be seen. It runs in
 * the page and not in the worker, because a frame that is dragged cannot wait for a render. So
 * preview, crop and export calculate with the same code.
 */

type Place = [number, number]
export type GuideMode = 'vertical' | 'horizontal' | 'both' | 'auto'
export type GuideLine = { from: Place; to: Place; direction: 'vertical' | 'horizontal' }
export type Corners = [Place, Place, Place, Place]
/** Places are fractions of the photo after the correction of the lens. */
export type Guides = { mode: GuideMode; lines: GuideLine[]; strength: number; aspect: number }
export type GuideProblem =
  'tooFewLines' | 'lineTooShort' | 'linesTooClose' | 'linesDisagree' | 'tooStrong'

type Adjustments = {
  crop?: { rotation?: number }
  geometry?: unknown
  distortion?: { k1: number; k2: number }
}
type Functions = {
  corners_from_guides: (
    width: number,
    height: number,
    guides: Guides
  ) => { corners?: Corners; problem?: GuideProblem }
  covered_area: (width: number, height: number, adjustments: Adjustments) => { polygon: Place[] }
  largest_crop: (
    width: number,
    height: number,
    adjustments: Adjustments,
    aspect?: number,
    inside?: CropRect
  ) => CropRect | undefined
}

let functions: Functions | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

/** Takes the module of the renderer, once it is started. One before 0.8 cannot do this. */
export function provideGeometry(module: object) {
  if (!('corners_from_guides' in module)) return
  functions = module as Functions
  listeners.forEach((listener) => listener())
}

export function loadGeometry(): Promise<void> {
  loading ??= Promise.all([
    import('@JoMe92/quickfix-renderer/quickfix_renderer.js'),
    import('@JoMe92/quickfix-renderer/quickfix_renderer_bg.wasm?url'),
  ])
    .then(async ([module, { default: url }]) => {
      if (!('corners_from_guides' in module)) return
      await module.default({ module_or_path: url })
      provideGeometry(module)
    })
    .catch((error) => {
      loading = null
      console.error('The geometry of the renderer could not be loaded', error)
    })
  return loading
}

export const geometryReady = () => functions !== null

export function useGeometryReady(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, geometryReady)
}

/** Only the ratio matters. Large, so that the renderer does not round to visible steps. */
const LONG_EDGE = 6000
const sizeOf = (ratio: number): [number, number] =>
  ratio >= 1
    ? [LONG_EDGE, Math.round(LONG_EDGE / ratio)]
    : [Math.round(LONG_EDGE * ratio), LONG_EDGE]

const adjustmentsOf = (geometry: QuickFixGeometryState, angle: number): Adjustments => {
  const { distortionK1: k1, distortionK2: k2, corners, guides: _, ...sliders } = geometry
  return {
    crop: { rotation: 0 - angle },
    geometry: { ...sliders, ...(corners && { corners }) },
    ...((k1 || k2) && { distortion: { k1, k2 } }),
  }
}

/** Whether parts of the frame can be empty because of it. */
export const bendsPhoto = (geometry: QuickFixGeometryState) =>
  Boolean(
    geometry.corners ||
    geometry.vertical ||
    geometry.horizontal ||
    geometry.distortionK1 ||
    geometry.distortionK2
  )

const round = (value: number) => Number(value.toFixed(6)) + 0

/** The corners that make the lines straight, or why there are none. */
export function cornersOf(
  guides: Guides,
  ratio: number
): { corners: Corners; problem: null } | { corners: null; problem: GuideProblem | null } {
  if (!functions) return { corners: null, problem: null }
  const { corners, problem } = functions.corners_from_guides(...sizeOf(ratio), guides)
  if (!corners) return { corners: null, problem: problem ?? 'tooFewLines' }
  return { corners: corners.map(([x, y]) => [round(x), round(y)]) as Corners, problem: null }
}

/** The largest crop without empty corners inside of `inside`. `angle` is clockwise. */
export function largestCrop(
  geometry: QuickFixGeometryState,
  angle: number,
  ratio: number,
  aspect: number | undefined,
  inside: CropRect
): CropRect | null {
  return (
    functions?.largest_crop(...sizeOf(ratio), adjustmentsOf(geometry, angle), aspect, inside) ??
    null
  )
}

/** So much of the long edge stays free, like in the renderer: a crop is rounded to pixels. */
const MARGIN = 1.02e-3
type Side = [x: number, y: number, limit: number]
let lastSides: { key: string; sides: Side[] } | null = null

/** The sides of the part that shows the photo: a place is inside if `x * u + y * v <= limit`. */
function sidesOf(geometry: QuickFixGeometryState, angle: number, ratio: number): Side[] {
  const key = JSON.stringify([geometry, angle, ratio])
  if (lastSides?.key === key) return lastSides.sides
  const { polygon } = functions!.covered_area(...sizeOf(ratio), adjustmentsOf(geometry, angle))
  const [w, h] = [ratio / Math.max(ratio, 1), 1 / Math.max(ratio, 1)]
  const sides = polygon.flatMap(([x, y], index): Side[] => {
    const [nextX, nextY] = polygon[(index + 1) % polygon.length]
    const [dx, dy] = [(nextX - x) * w, (nextY - y) * h]
    const length = Math.hypot(dx, dy)
    if (length < 1e-9) return []
    const [nx, ny] = [dy / length, -dx / length]
    const limit = nx * x * w + ny * y * h
    // The edge of the frame itself needs no margin.
    const straight = Math.max(Math.abs(nx), Math.abs(ny)) > 1 - 1e-7
    const end = Math.max(nx, 0) * w + Math.max(ny, 0) * h
    const margin = straight && Math.abs(limit - end) < 1e-6 ? 0 : MARGIN
    return [[nx * w, ny * h, limit - margin]]
  })
  lastSides = { key, sides }
  return sides
}

/** Whether a frame has no empty corners. */
export function showsPhoto(
  { x, y, width, height }: CropRect,
  geometry: QuickFixGeometryState,
  angle: number,
  ratio: number
): boolean {
  if (!functions) return true
  if (x < -1e-6 || y < -1e-6 || x + width > 1 + 1e-6 || y + height > 1 + 1e-6) return false
  const sides = sidesOf(geometry, angle, ratio)
  return (
    sides.length > 2 &&
    sides.every(
      ([a, b, limit]) =>
        Math.max(a * x, a * (x + width)) + Math.max(b * y, b * (y + height)) <= limit + 4e-5
    )
  )
}
