import type { CropAspectRatioId, CropRect } from './types'
import type { QuickFixCropState, QuickFixGeometryState } from './edits/crop'
import { bendsPhoto, geometryReady, largestCrop, showsPhoto } from './perspective/geometry'
import { rememberWish, wishFor } from './perspective/wishes'
import { t as say } from '../../shared/i18n'

/**
 * Frames are fractions of the photo, like in the renderer: the photo is turned
 * around its centre, keeps its size, and the frame is cut out of the result.
 */

/** Left and right change places, or top and bottom. */
export type MirrorAxis = 'horizontal' | 'vertical'

type Bounds = Pick<CropDraft, 'angle' | 'photoRatio' | 'geometry'>

export type CropHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** A crop that is being edited and not stored yet. */
export type CropDraft = {
  assetId: string
  /** Width / height of the whole photo. */
  photoRatio: number
  /** The wanted frame. Turning the photo may allow only a smaller one. */
  frame: CropRect
  /** Clockwise, in degrees. The renderer counts the other way round. */
  angle: number
  ratioId: CropAspectRatioId
  /** Whether the formats are taller than wide. Without a choice, it is like the photo. */
  tall?: boolean
  /** Width / height of the frame, or null for any shape. */
  ratio: number | null
  /**
   * The perspective, if the frame keeps out of the corners that it leaves empty. Without it, only
   * the angle counts: an older crop with empty corners stays as it is.
   */
  geometry?: QuickFixGeometryState
  /**
   * The picture on a scan of film. Beside it is the holder, so a ratio never makes the frame
   * larger than this. Only the hand does.
   */
  within?: CropRect
}

export const MAX_CROP_ANGLE = 45
const MIN_FRAME_EDGE = 0.08
export const FULL_FRAME: CropRect = { x: 0, y: 0, width: 1, height: 1 }

export const CROP_RATIO_OPTIONS: { id: CropAspectRatioId; label: string; ratio?: number }[] = [
  { id: 'free', label: say('Free') },
  { id: 'original', label: say('Original') },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '5:4', label: '5:4', ratio: 5 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '2:1', label: '2:1', ratio: 2 },
  { id: 'own', label: say('Own') },
]

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min))
}

/** How much of the available space the frame needs. Above 1 it leaves the photo. */
function extent(frame: CropRect, angle: number, photoRatio: number): number {
  const radians = (angle * Math.PI) / 180
  const sin = Math.sin(radians)
  const cos = Math.cos(radians)
  const halfW = (frame.width * photoRatio) / 2
  const halfH = frame.height / 2
  const x = (frame.x + frame.width / 2 - 0.5) * photoRatio
  const y = frame.y + frame.height / 2 - 0.5
  return Math.max(
    (Math.abs(x) + halfW) / (photoRatio / 2),
    (Math.abs(y) + halfH) / 0.5,
    (Math.abs(x * cos + y * sin) + halfW * Math.abs(cos) + halfH * Math.abs(sin)) /
      (photoRatio / 2),
    (Math.abs(y * cos - x * sin) + halfW * Math.abs(sin) + halfH * Math.abs(cos)) / 0.5
  )
}

/** Whether the frame shows only the photo. */
const isInside = (frame: CropRect, draft: Bounds) =>
  draft.geometry
    ? showsPhoto(frame, draft.geometry, draft.angle, draft.photoRatio)
    : extent(frame, draft.angle, draft.photoRatio) <= 1 + 1e-6

/** Shrinks the frame towards the centre of the photo until it has no empty corners. */
export function fitFrame(frame: CropRect, angle: number, photoRatio: number): CropRect {
  const needed = extent(frame, angle, photoRatio)
  // Stored frames are rounded, which must not make them shrink again.
  if (needed <= 1 + 5e-5) return frame
  const scale = 1 / needed
  return {
    x: 0.5 + (frame.x - 0.5) * scale,
    y: 0.5 + (frame.y - 0.5) * scale,
    width: frame.width * scale,
    height: frame.height * scale,
  }
}

/** The frame of the draft that is possible with its angle. */
export function visibleFrame(draft: CropDraft): CropRect {
  const { frame, angle, photoRatio, geometry } = draft
  if (!geometry) return fitFrame(frame, angle, photoRatio)
  const known = visibleFrames.get(draft)
  if (known) return known
  const found = largestCrop(geometry, angle, photoRatio, undefined, frame) ?? frame
  visibleFrames.set(draft, found)
  return found
}
/** The frame is asked for several times in each render. */
const visibleFrames = new WeakMap<CropDraft, CropRect>()

/** Goes from a valid frame towards the wanted one and stops at the edge of the photo. */
function approach(from: CropRect, to: CropRect, bounds: Bounds): CropRect {
  const at = (t: number): CropRect => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  })
  const valid = (t: number) => isInside(at(t), bounds)
  if (valid(1)) return to
  let low = 0
  let high = 1
  for (let i = 0; i < 20; i += 1) {
    const middle = (low + high) / 2
    if (valid(middle)) low = middle
    else high = middle
  }
  return at(low)
}

export function moveFrame(draft: CropDraft, start: CropRect, dx: number, dy: number): CropRect {
  // One axis after the other, so the frame slides along an edge.
  const moved = approach(start, { ...start, x: start.x + dx }, draft)
  return approach(moved, { ...moved, y: moved.y + dy }, draft)
}

/** Resizes the frame. The opposite corner or edge stays in place. */
export function resizeFrame(
  draft: CropDraft,
  start: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number
): CropRect {
  const { photoRatio, ratio } = draft
  const signX = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const signY = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const width = Math.max(MIN_FRAME_EDGE, start.width + signX * dx)
  const height = Math.max(MIN_FRAME_EDGE, start.height + signY * dy)

  if (ratio) {
    // A corner follows the drag along the diagonal, an edge along its own axis.
    const w = signX ? start.width * photoRatio : 0
    const h = signY ? start.height : 0
    const grown = (w * signX * dx * photoRatio + h * signY * dy) / (w * w + h * h)
    const wanted = Math.max(1 + grown, MIN_FRAME_EDGE / Math.min(start.width, start.height))
    const next = { width: start.width * wanted, height: start.height * wanted }
    // 0 keeps the left or top edge, 1 the right or bottom one, 0.5 the centre.
    const target = {
      ...next,
      x: start.x + ((1 - signX) / 2) * (start.width - next.width),
      y: start.y + ((1 - signY) / 2) * (start.height - next.height),
    }
    return approach(start, target, draft)
  }

  // An edge that is not dragged keeps its size, even one below the minimum.
  const wide = signX && {
    width,
    x: signX < 0 ? start.x + start.width - width : start.x,
  }
  const tall = signY && {
    height,
    y: signY < 0 ? start.y + start.height - height : start.y,
  }
  // Both edges at once first, as one of them can make room for the other. Beyond
  // the photo each edge goes as far as it can.
  let frame = approach(start, { ...start, ...wide, ...tall }, draft)
  frame = approach(frame, { ...frame, ...wide }, draft)
  return approach(frame, { ...frame, ...tall }, draft)
}

/** The largest frame of this shape inside of `within`, as close as possible to that centre. */
function largestFrame(
  ratio: number,
  photoRatio: number,
  around: CropRect = FULL_FRAME,
  within: CropRect = FULL_FRAME
): CropRect {
  const room = (within.width / within.height) * photoRatio
  const width = within.width * Math.min(1, ratio / room)
  const height = within.height * Math.min(1, room / ratio)
  const [right, bottom] = [within.x + within.width, within.y + within.height]
  return {
    width,
    height,
    x: clamp(around.x + (around.width - width) / 2, within.x, right - width),
    y: clamp(around.y + (around.height - height) / 2, within.y, bottom - height),
  }
}

/** The smallest frame with both of them. */
function bothFrames(a: CropRect, b: CropRect): CropRect {
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)]
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  }
}

function withRatio(draft: CropDraft, ratio: number): CropDraft {
  // Whoever has made the frame larger by hand wants what is there.
  const within = draft.within && bothFrames(draft.within, draft.frame)
  const frame = largestFrame(ratio, draft.photoRatio, draft.frame, within)
  return { ...draft, ratio, frame, ...(within && { within }) }
}

/** 4:3 means 3:4 on a portrait photo, and after the frame was turned. */
export const isTall = ({ tall, photoRatio }: CropDraft) => tall ?? photoRatio < 1

/** The format as the frame will have it, so that 4:5 and 9:16 can be found. */
export const ratioLabel = (label: string, draft: CropDraft) =>
  isTall(draft) ? label.replace(/^(\d+):(\d+)$/, '$2:$1') : label

export function chooseRatio(draft: CropDraft, ratioId: CropAspectRatioId): CropDraft {
  if (ratioId === 'free') return { ...draft, ratioId, ratio: null, frame: visibleFrame(draft) }
  // Starts with the shape the frame has, until other numbers are entered.
  if (ratioId === 'own') return { ...draft, ratioId, ratio: frameRatio(draft) }
  const option = CROP_RATIO_OPTIONS.find(({ id }) => id === ratioId)?.ratio
  if (!option) return withRatio({ ...draft, ratioId }, draft.photoRatio)
  return withRatio({ ...draft, ratioId }, isTall(draft) ? 1 / option : option)
}

/** Beyond this, the frame would be a line. */
const MAX_OWN_RATIO = 20

/** Width / height of the frame as it is shown. */
function frameRatio(draft: CropDraft): number {
  const frame = visibleFrame(draft)
  return (frame.width / frame.height) * draft.photoRatio
}

/** A ratio in numbers of the user, or the same draft if they make no usable frame. */
export function chooseOwnRatio(draft: CropDraft, width: number, height: number): CropDraft {
  const ratio = width / height
  if (!(width > 0 && height > 0 && ratio <= MAX_OWN_RATIO && ratio >= 1 / MAX_OWN_RATIO))
    return draft
  return withRatio({ ...draft, ratioId: 'own' }, ratio)
}

/** Two numbers for a ratio: whole ones if they are small, like 7 and 5, or 2.39 and 1. */
export function ratioNumbers(ratio: number): [number, number] {
  for (let height = 1; height <= 20; height += 1) {
    const width = Math.round(ratio * height)
    if (width && Math.abs(width / height / ratio - 1) < 5e-4) return [width, height]
  }
  const round = (value: number) => Math.round(value * 100) / 100
  return ratio >= 1 ? [round(ratio), 1] : [1, round(1 / ratio)]
}

/** Swaps width and height of the frame, or of the formats if none is chosen yet. */
export function turnFrame(draft: CropDraft): CropDraft {
  const ratio = draft.ratio && 1 / draft.ratio
  // "Original" and "Own" can lie across the format that was chosen before.
  const tall = ratio && ratio !== 1 ? ratio < 1 : !isTall(draft)
  return ratio ? withRatio({ ...draft, tall }, ratio) : { ...draft, tall }
}

function matchRatio(crop: QuickFixCropState, photoRatio: number): CropAspectRatioId {
  const ratio = crop.aspectRatio
  if (!ratio) return 'free'
  const same = (a: number, b: number) => Math.abs(a / b - 1) < 0.01
  // The original ratio is never stored without a frame.
  if (crop.rect && same(ratio, photoRatio)) return 'original'
  const long = Math.max(ratio, 1 / ratio)
  const option = CROP_RATIO_OPTIONS.find((entry) => entry.ratio && same(long, entry.ratio))
  return option?.id ?? 'own'
}

/** The part that is shown, before the photo is turned. */
export function visibleRect({ rect, aspectRatio }: QuickFixCropState, ratio: number): CropRect {
  if (rect) return rect
  if (!aspectRatio || Math.abs(aspectRatio - ratio) < 1e-3) return FULL_FRAME
  return largestFrame(aspectRatio, ratio)
}

/**
 * The picture that a crop with a ratio was made from, by photo and stored crop. Otherwise each
 * ratio would start from the one before it, and the frame would get smaller and smaller.
 */
const pictures = new Map<string, CropRect>()
const pictureKey = (assetId: string, crop: QuickFixCropState) =>
  JSON.stringify([assetId, crop.rotation, crop.rect && toStoredRect(crop.rect)])

/** The same draft for a developed scan, on which the crop marks the picture. */
export function withinPicture(draft: CropDraft, saved: QuickFixCropState): CropDraft {
  if (!saved.rect) return draft
  return { ...draft, within: pictures.get(pictureKey(draft.assetId, saved)) ?? draft.frame }
}

export function createCropDraft(
  assetId: string,
  saved: QuickFixCropState,
  photoRatio: number,
  geometry?: QuickFixGeometryState
): CropDraft {
  const bound =
    geometry && bendsPhoto(geometry) && geometryReady()
      ? Boolean(geometry.corners) ||
        showsPhoto(visibleRect(saved, photoRatio), geometry, 0 - saved.rotation, photoRatio)
      : false
  const crop = (bound && wishFor(saved)) || saved
  const ratio = crop.aspectRatio
  return {
    ...(bound && { geometry }),
    assetId,
    photoRatio,
    angle: 0 - crop.rotation,
    ratio,
    ratioId: matchRatio(crop, photoRatio),
    tall: ratio && ratio !== 1 ? ratio < 1 : undefined,
    frame: crop.rect ?? (ratio ? largestFrame(ratio, photoRatio) : FULL_FRAME),
  }
}

export function resetCropDraft(draft: CropDraft): CropDraft {
  return {
    ...draft,
    frame: FULL_FRAME,
    within: undefined,
    angle: 0,
    ratio: null,
    ratioId: 'free',
    tall: undefined,
  }
}

export function toStoredRect(frame: CropRect): CropRect {
  const round = (value: number) => clamp(Math.round(value * 1e5) / 1e5, 0, 1)
  return {
    x: round(frame.x),
    y: round(frame.y),
    width: round(frame.width),
    height: round(frame.height),
  }
}

export function cropFromDraft(draft: CropDraft): QuickFixCropState {
  const rect = toStoredRect(visibleFrame(draft))
  if (draft.geometry)
    rememberWish(
      { rotation: 0 - draft.angle, aspectRatio: draft.ratio, rect },
      { rotation: 0 - draft.angle, aspectRatio: draft.ratio, rect: draft.frame }
    )
  if (!draft.angle && rect.width > 0.999 && rect.height > 0.999) {
    // Nothing is cut off here, but the ratio still counts for other photos of a selection.
    return {
      rotation: 0,
      aspectRatio: draft.ratioId === 'original' ? null : draft.ratio,
      rect: null,
    }
  }
  const crop = { rotation: 0 - draft.angle, aspectRatio: draft.ratio, rect }
  if (draft.within)
    pictures.set(pictureKey(draft.assetId, crop), bothFrames(draft.within, draft.frame))
  return crop
}

/** The part that shows the same after the photo was mirrored. */
export function mirrorCrop(crop: QuickFixCropState, axis: MirrorAxis): QuickFixCropState {
  const { rect } = crop
  return {
    ...crop,
    rotation: 0 - crop.rotation,
    rect: rect && {
      ...rect,
      ...(axis === 'horizontal'
        ? { x: clamp(1 - rect.x - rect.width, 0, 1) }
        : { y: clamp(1 - rect.y - rect.height, 0, 1) }),
    },
  }
}

/** The same crop for another photo, which may have a different shape. */
export function cropForPhoto(
  crop: QuickFixCropState,
  fromRatio: number | null | undefined,
  toRatio: number | null | undefined
): QuickFixCropState {
  if (!crop.rect || !fromRatio || !toRatio || Math.abs(fromRatio / toRatio - 1) < 0.01) return crop
  const ratio = crop.aspectRatio ?? (crop.rect.width / crop.rect.height) * fromRatio
  return {
    ...crop,
    rect: toStoredRect(fitFrame(largestFrame(ratio, toRatio), 0 - crop.rotation, toRatio)),
  }
}

/** Below, a size only says how wide a photo is compared with its height. */
const LEAST_PIXELS = 500

/** The pixels of the finished photo, or null as long as its size is not known. */
export function finishedSize(
  size: { width: number; height: number } | null | undefined,
  crop: QuickFixCropState | undefined
): { width: number; height: number } | null {
  if (!size || Math.max(size.width, size.height) < LEAST_PIXELS) return null
  // Rounded like the renderer does it, which counts with 32 bits.
  const pixels = (value: number) => Math.max(1, Math.round(Math.fround(value)))
  if (crop?.rect)
    return {
      width: pixels(size.width * Math.fround(crop.rect.width)),
      height: pixels(size.height * Math.fround(crop.rect.height)),
    }
  const ratio = crop?.aspectRatio
  if (!ratio) return size
  return size.width / size.height > ratio
    ? { width: pixels(size.height * Math.fround(ratio)), height: size.height }
    : { width: size.width, height: pixels(size.width / Math.fround(ratio)) }
}
