import type { Corners, GuideLine, Guides } from '../perspective/geometry'
import type { CropRect } from '../types'
import { deepEqual, sanitizeBoolean, sanitizeNumber } from './values'

/** Crop and geometry. */

export type QuickFixCropState = {
  rotation: number
  /** Keeps the shape of the frame. Without a frame, the crop is centred. */
  aspectRatio: number | null
  /** Visible part after the rotation, as fractions of the photo. */
  rect: CropRect | null
}

export type QuickFixGeometryState = {
  vertical: number
  horizontal: number
  flipVertical: boolean
  flipHorizontal: boolean
  distortionK1: number
  distortionK2: number
  /** The places that become the corners. They work before the flips and the sliders. */
  corners: Corners | null
  /** The lines that led to them, so that they can be changed. */
  guides: Guides | null
}

export const CROP_DEFAULTS: QuickFixCropState = { rotation: 0, aspectRatio: null, rect: null }

export const GEOMETRY_DEFAULTS: QuickFixGeometryState = {
  vertical: 0,
  horizontal: 0,
  flipVertical: false,
  flipHorizontal: false,
  distortionK1: 0,
  distortionK2: 0,
  corners: null,
  guides: null,
}

export const cropEqual = (a: QuickFixCropState, b: QuickFixCropState) => {
  if (Math.abs(a.rotation - b.rotation) >= 1e-3) return false
  if (!deepEqual(a.rect, b.rect)) return false
  if (a.aspectRatio === b.aspectRatio) return true
  if (typeof a.aspectRatio === 'number' && typeof b.aspectRatio === 'number') {
    return Math.abs(a.aspectRatio - b.aspectRatio) < 1e-4
  }
  return false
}

export const geometryEqual = (a: QuickFixGeometryState, b: QuickFixGeometryState) =>
  Math.abs(a.vertical - b.vertical) < 1e-3 &&
  Math.abs(a.horizontal - b.horizontal) < 1e-3 &&
  a.flipVertical === b.flipVertical &&
  a.flipHorizontal === b.flipHorizontal &&
  Math.abs(a.distortionK1 - b.distortionK1) < 1e-3 &&
  Math.abs(a.distortionK2 - b.distortionK2) < 1e-3 &&
  deepEqual(a.corners, b.corners) &&
  deepEqual(a.guides, b.guides)

export function cropToPayload(state: QuickFixCropState) {
  if (cropEqual(state, CROP_DEFAULTS)) return {}
  return {
    crop: {
      rotation: state.rotation,
      aspect_ratio: state.aspectRatio ?? undefined,
      rect: state.rect ?? undefined,
    },
  }
}

function sanitizeCropRect(value: unknown): CropRect | null {
  const { x, y, width, height } = (value ?? {}) as Partial<CropRect>
  const inRange = [x, y, width, height].every(
    (entry) => typeof entry === 'number' && entry >= 0 && entry <= 1
  )
  return inRange && width && height ? { x: x!, y: y!, width, height } : null
}

export function cropFromPayload(payload: unknown): QuickFixCropState {
  const data = (payload ?? {}) as any
  const defaults = CROP_DEFAULTS

  let ar = data.aspectRatio !== undefined ? data.aspectRatio : data.aspect_ratio

  if (typeof ar === 'string' && ar.includes(':')) {
    const parts = ar.split(':').map(Number)
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1]) && parts[1] !== 0) {
      ar = parts[0] / parts[1]
    } else {
      ar = null
    }
  }

  // Treat non-positive or non-finite values as null (Original/Free)
  const validAspectRatio = typeof ar === 'number' && Number.isFinite(ar) && ar > 0 ? ar : null

  return {
    rotation: sanitizeNumber(data.rotation, defaults.rotation),
    aspectRatio: validAspectRatio ?? defaults.aspectRatio,
    rect: sanitizeCropRect(data.rect),
  }
}

export function geometryToPayload(state: QuickFixGeometryState) {
  if (geometryEqual(state, GEOMETRY_DEFAULTS)) return {}
  const { distortionK1: k1, distortionK2: k2, ...geometry } = state
  return {
    geometry: {
      vertical: geometry.vertical,
      horizontal: geometry.horizontal,
      flipVertical: geometry.flipVertical,
      flipHorizontal: geometry.flipHorizontal,
      ...(geometry.corners && { corners: geometry.corners }),
      ...(geometry.guides && { guides: geometry.guides }),
    },
    // Distortion is separate in the renderer.
    ...((k1 !== 0 || k2 !== 0) && { distortion: { k1, k2 } }),
  }
}

/** Reads all edits, because distortion is separate in them. */
export function geometryFromPayload({ geometry, distortion }: any): QuickFixGeometryState {
  const state = sanitizeGeometry(geometry)
  if (typeof distortion?.k1 === 'number') state.distortionK1 = distortion.k1
  if (typeof distortion?.k2 === 'number') state.distortionK2 = distortion.k2
  return state
}

const isPlace = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every((entry) => Number.isFinite(entry))

function sanitizeCorners(value: unknown): Corners | null {
  return Array.isArray(value) && value.length === 4 && value.every(isPlace)
    ? (value as Corners)
    : null
}

const MODES = ['vertical', 'horizontal', 'both', 'auto']

function sanitizeGuides(value: any): Guides | null {
  if (!MODES.includes(value?.mode) || !Array.isArray(value.lines)) return null
  const lines = value.lines.filter(
    (line: any) =>
      isPlace(line?.from) &&
      isPlace(line.to) &&
      (line.direction === 'vertical' || line.direction === 'horizontal')
  )
  if (!lines.length) return null
  return {
    mode: value.mode,
    lines: lines.map(({ from, to, direction }: GuideLine) => ({ from, to, direction })),
    strength: sanitizeNumber(value.strength, 1),
    aspect: sanitizeNumber(value.aspect, 0),
  }
}

function sanitizeGeometry(payload: unknown): QuickFixGeometryState {
  const data = (payload ?? {}) as any
  const defaults = GEOMETRY_DEFAULTS
  return {
    vertical: sanitizeNumber(data.vertical, defaults.vertical),
    horizontal: sanitizeNumber(data.horizontal, defaults.horizontal),
    flipVertical: sanitizeBoolean(data.flipVertical, defaults.flipVertical),
    flipHorizontal: sanitizeBoolean(data.flipHorizontal, defaults.flipHorizontal),
    distortionK1: sanitizeNumber(data.distortionK1, defaults.distortionK1),
    distortionK2: sanitizeNumber(data.distortionK2, defaults.distortionK2),
    corners: sanitizeCorners(data.corners),
    guides: sanitizeGuides(data.guides),
  }
}
