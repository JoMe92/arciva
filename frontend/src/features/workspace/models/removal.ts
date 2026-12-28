import { fetchPhotoPart } from '../../../shared/api/assets'
import { storeEditImage } from '../../../shared/api/editImages'
import { encodePng, profileOfJpeg } from '../../../shared/png'
import { bitmapPixels } from '../layers/photoPixels'
import type { Patch, Stroke } from '../layers/types'
import { createDefaultQuickFixState, quickFixStateToPayload } from '../quickFixState'
import type { QuickFixState } from '../quickFixState'
import type { PhotoSource } from '../worker/client'
import { boundsOf, grow, resample, soften } from './masks'
import { fillGap, type Report } from './objectModels'
import { t } from '../../../shared/i18n'

/** `[x, y, width, height]` as fractions of the photo. */
export type Rect = [number, number, number, number]
/** What is to be removed: painted, or a mask of the whole photo. */
export type Unwanted = { strokes: Stroke[] } | { mask: Uint8Array; width: number; height: number }

/** The server takes no larger images. */
const MAX_SIDE = 1000
/** Fraction of the long edge that the model sees at least. */
const LEAST = 0.1

/** Width and height, as fractions of the long edge. */
const scaleOf = (ratio: number): [number, number] => (ratio >= 1 ? [1, 1 / ratio] : [ratio, 1])

/** The place itself. */
export function placeOf(unwanted: Unwanted, ratio: number): Rect | null {
  if ('mask' in unwanted) {
    const { mask, width, height } = unwanted
    const sure = mask.map((value) => (value > 127 ? 1 : 0))
    const found = boundsOf(sure, width, height)
    if (!found) return null
    const [left, top, right, bottom] = found
    return [left / width, top / height, (right - left) / width, (bottom - top) / height]
  }
  const scale = scaleOf(ratio)
  const edges = [0, 1].map((axis) => {
    const ends = unwanted.strokes.flatMap(({ points, radius }) =>
      points
        .filter((_, index) => index % 2 === axis)
        .flatMap((value) => [value - radius / scale[axis], value + radius / scale[axis]])
    )
    return [Math.max(0, Math.min(...ends)), Math.min(1, Math.max(...ends))]
  })
  const [[left, right], [top, bottom]] = edges
  return right > left && bottom > top ? [left, top, right - left, bottom - top] : null
}

/** The part of the photo that the model sees: a square around the place, if there is room. */
export function surroundings([x, y, width, height]: Rect, ratio: number): Rect {
  const scale = scaleOf(ratio)
  const side = Math.max(LEAST, 2 * Math.max(width * scale[0], height * scale[1]))
  const along = (start: number, length: number, size: number) => {
    const wanted = Math.min(1, side / size)
    const from = Math.max(0, Math.min(1 - wanted, start + length / 2 - wanted / 2))
    return [from, wanted]
  }
  const [left, partWidth] = along(x, width, scale[0])
  const [top, partHeight] = along(y, height, scale[1])
  return [left, top, partWidth, partHeight]
}

/** How much of each pixel of a part of the photo is to be removed. */
function gapIn(part: Rect, unwanted: Unwanted, ratio: number, width: number, height: number) {
  if ('mask' in unwanted) {
    const size: [number, number] = [unwanted.width, unwanted.height]
    return resample(unwanted.mask, size, [width, height], part)
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error(t('The browser has no canvas'))
  context.lineCap = context.lineJoin = 'round'
  const [left, top, partWidth, partHeight] = part
  const longEdge = width / (partWidth * scaleOf(ratio)[0])
  for (const { points, radius } of unwanted.strokes) {
    context.lineWidth = 2 * radius * longEdge
    context.beginPath()
    for (let at = 0; at < points.length; at += 2) {
      const x = ((points[at] - left) / partWidth) * width
      const y = ((points[at + 1] - top) / partHeight) * height
      if (at === 0) context.moveTo(x, y)
      // A line without length is a dot.
      context.lineTo(x, y)
    }
    context.stroke()
  }
  const { data } = context.getImageData(0, 0, width, height)
  return Uint8Array.from({ length: width * height }, (_, at) => data[at * 4 + 3])
}

/** The part with all pixels and earlier repairs, in the color values of the file. */
async function readPart(
  { assetId }: PhotoSource,
  state: QuickFixState,
  [x, y, width, height]: Rect,
  ratio: number,
  signal: AbortSignal
): Promise<{ image: ImageData; profile: Uint8Array | null }> {
  const scale = scaleOf(ratio)
  const longest = Math.max(width * scale[0], height * scale[1])
  const jpeg = await fetchPhotoPart(
    assetId,
    {
      x,
      y,
      width,
      height,
      photo_width: Math.max(1, Math.floor((MAX_SIDE / longest) * scale[0])),
      adjustments: quickFixStateToPayload({
        ...createDefaultQuickFixState(),
        film: state.film,
        profile: state.profile,
        calibration: state.calibration,
        retouch: state.retouch,
      }),
    },
    signal
  )
  const bitmap = await createImageBitmap(jpeg, { colorSpaceConversion: 'none' })
  return { image: bitmapPixels(bitmap), profile: profileOfJpeg(await jpeg.arrayBuffer()) }
}

/** Replaces something with what could be behind it. Null if nothing is marked. */
export async function removeFromPhoto(
  source: PhotoSource,
  state: QuickFixState,
  unwanted: Unwanted,
  ratio: number,
  report: Report,
  signal: AbortSignal
): Promise<Patch | null> {
  const place = placeOf(unwanted, ratio)
  if (!place) return null
  const part = surroundings(place, ratio)
  const { image, profile } = await readPart(source, state, part, ratio, signal)
  const { width, height, data } = image

  // Objects shine a little into what is around them, so that a border would stay.
  const margin = Math.max(
    2,
    Math.round(Math.max(width, height) * ('mask' in unwanted ? 0.014 : 0.004))
  )
  const marked = gapIn(part, unwanted, ratio, width, height).map((value) => (value > 80 ? 255 : 0))
  const gap = grow(marked, width, height, margin)
  for (let at = 0; at < gap.length; at++) data[at * 4 + 3] = gap[at] ? 0 : 255
  const filled = await fillGap(image, report, signal)

  // The model works with 512 pixels, so only the gap itself is taken from it.
  const edge = Math.max(1, Math.round(margin / 2))
  const cover = soften(grow(gap, width, height, edge), width, height, edge)
  const bounds = boundsOf(cover, width, height)
  if (!bounds) return null
  const [left, top, right, bottom] = bounds
  const [patchWidth, patchHeight] = [right - left, bottom - top]
  const patch = new Uint8Array(patchWidth * patchHeight * 4)
  for (let y = 0; y < patchHeight; y++) {
    const from = (top + y) * width + left
    patch.set(filled.subarray(from * 4, (from + patchWidth) * 4), y * patchWidth * 4)
    for (let x = 0; x < patchWidth; x++) patch[(y * patchWidth + x) * 4 + 3] = cover[from + x]
  }
  const png = await encodePng(patch, patchWidth, patchHeight, profile)
  signal.throwIfAborted()
  const name = await storeEditImage(source.assetId, png)
  return {
    type: 'patch',
    image: name,
    rect: [
      part[0] + (left / width) * part[2],
      part[1] + (top / height) * part[3],
      (patchWidth / width) * part[2],
      (patchHeight / height) * part[3],
    ],
    quarters: 0,
    opacity: 1,
  }
}
