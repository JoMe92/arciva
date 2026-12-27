import { cropForPhoto, toStoredRect, visibleRect } from '../cropUtils'
import type { QuickFixCropState, QuickFixGeometryState } from '../edits/crop'
import { resetQuickFixGroup } from '../edits/compare'
import { DEFAULT_STATE } from '../edits/defaults'
import type { QuickFixGroupKey, QuickFixState } from '../edits/types'
import { bendsPhoto, cornersOf, geometryReady, largestCrop, type Guides } from './geometry'
import { rememberWish, wishFor } from './wishes'

/** Keeps the crop inside of the photo when its perspective changes. */

/** The crop without empty corners that shows as much as possible of the wanted one. */
export function fitCrop(
  wanted: QuickFixCropState,
  geometry: QuickFixGeometryState,
  ratio: number
): QuickFixCropState {
  if (!geometryReady() || !(bendsPhoto(geometry) || wanted.rotation)) return wanted
  const inside = visibleRect(wanted, ratio)
  const found = largestCrop(
    geometry,
    0 - wanted.rotation,
    ratio,
    wanted.aspectRatio ?? undefined,
    inside
  )
  if (!found) return wanted
  const same = (['x', 'y', 'width', 'height'] as const).every(
    (name) => Math.abs(found[name] - inside[name]) < 2e-5
  )
  if (same) return wanted
  const crop = { ...wanted, rect: toStoredRect(found) }
  rememberWish(crop, wanted)
  return crop
}

/** What the user chose, before the crop became smaller because of the perspective. */
export function wantedCrop(
  crop: QuickFixCropState,
  geometry: QuickFixGeometryState,
  ratio: number
): QuickFixCropState {
  const known = wishFor(crop)
  if (known || !crop.rect || crop.aspectRatio || !bendsPhoto(geometry)) return known ?? crop
  // Nobody chose a crop if it is the largest one that there is.
  const whole = { ...crop, rect: null }
  const largest = fitCrop(whole, geometry, ratio).rect
  const own = crop.rect
  const same =
    largest &&
    (['x', 'y', 'width', 'height'] as const).every(
      (name) => Math.abs(largest[name] - own[name]) < 1e-4
    )
  return same ? whole : crop
}

/** Another geometry, and the crop that fits to it. Without `ratio`, the crop stays. */
export function withGeometry(
  state: QuickFixState,
  geometry: QuickFixGeometryState,
  ratio: number | null | undefined
): QuickFixState {
  if (!ratio || !geometryReady()) return { ...state, geometry }
  const wanted = wantedCrop(state.crop, state.geometry, ratio)
  return { ...state, geometry, crop: fitCrop(wanted, geometry, ratio) }
}

/** The lines that count. */
export const countingLines = ({ mode, lines }: Pick<Guides, 'mode' | 'lines'>) =>
  mode === 'vertical' || mode === 'horizontal'
    ? lines.filter(({ direction }) => direction === mode)
    : lines

/** Makes the lines straight. If they cannot be, the photo stays as it is. */
export function withGuides(
  state: QuickFixState,
  guides: Guides | null,
  ratio: number
): QuickFixState {
  const { geometry } = state
  if (!guides?.lines.length)
    return withGeometry(state, { ...geometry, corners: null, guides: null }, ratio)
  const { corners, problem } = cornersOf(guides, ratio)
  return withGeometry(
    state,
    {
      ...geometry,
      guides,
      corners: corners ?? (problem === 'tooFewLines' ? null : geometry.corners),
    },
    ratio
  )
}

/** Without what was set in a tool, and without the empty corners that this could leave. */
export function withoutGroup(
  state: QuickFixState,
  group: QuickFixGroupKey,
  ratio: number | null | undefined
): QuickFixState {
  if (group === 'geometry') return withGeometry(state, DEFAULT_STATE.geometry, ratio)
  const next = resetQuickFixGroup(state, group)
  if (group === 'crop' && ratio && state.geometry.corners)
    next.crop = fitCrop(next.crop, state.geometry, ratio)
  return next
}

/** The crop and the geometry of `source` for another photo, which may have another shape. */
export function framingForPhoto(
  own: QuickFixState,
  source: QuickFixState,
  take: { crop: boolean; geometry: boolean },
  fromRatio: number | null | undefined,
  toRatio: number | null | undefined
): Pick<QuickFixState, 'crop' | 'geometry'> {
  const before = own.geometry
  let { crop, geometry } = own
  if (take.crop) crop = cropForPhoto(source.crop, fromRatio, toRatio)
  if (take.geometry) {
    geometry = source.geometry
    const { guides, corners } = geometry
    const other = fromRatio && toRatio && Math.abs(fromRatio / toRatio - 1) >= 0.01
    // The same corners would squash a photo of another shape.
    if (guides && corners && other)
      geometry = { ...geometry, corners: cornersOf(guides, toRatio).corners ?? corners }
  }
  if (!toRatio) return { crop, geometry }
  if (take.geometry) {
    const wanted = take.crop ? crop : wantedCrop(crop, before, toRatio)
    return { geometry, crop: fitCrop(wanted, geometry, toRatio) }
  }
  return { geometry, crop: geometry.corners ? fitCrop(crop, geometry, toRatio) : crop }
}
