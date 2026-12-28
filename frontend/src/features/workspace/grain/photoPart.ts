import { fetchPhotoPart } from '../../../shared/api/assets'
import { loadFile } from '../../../shared/api/files'
import type { PhotoPart } from '../worker/grainSamples'

/** Where a photo shows its grain best, as the middle of a part. */
type Place = { x: number; y: number }

export type Size = { width: number; height: number }
/** A part before it has the edits. `developed` says whether the server already did that. */
export type RawPart = PhotoPart & { developed: boolean }

/** Grain is strongest in middle gray, and only even areas do not hide it. */
const BEST_BRIGHTNESS = 0.45
const WEIGHT_OF_DETAIL = 8
/** Pixels of the longer side in which a place is looked for. Smaller, leaves look like a sky. */
const MEASURED = 1600

/**
 * The calmest place with middle brightness. `part` is the size of what is seen, from 0 to 1, and
 * `around` that of a larger part around it, which has to be inside of the photo as well.
 */
export function placeForGrain(
  { data, width, height }: ImageData,
  part: Size,
  around: Size = part
): Place {
  // A part covers two by two blocks, so that it can also lie between two others.
  const block = {
    width: Math.max(1, Math.floor((Math.min(1, part.width) * width) / 2)),
    height: Math.max(1, Math.floor((Math.min(1, part.height) * height) / 2)),
  }
  const columns = Math.floor(width / block.width)
  const rows = Math.floor(height / block.height)
  const brightness = new Float64Array(columns * rows)
  const detail = new Float64Array(columns * rows)
  const above = new Float32Array(width)
  for (let y = 0; y < rows * block.height; y++) {
    const row = Math.floor(y / block.height) * columns
    let before = 0
    for (let x = 0; x < columns * block.width; x++) {
      const at = 4 * (y * width + x)
      const value = (0.3 * data[at] + 0.59 * data[at + 1] + 0.11 * data[at + 2]) / 255
      const cell = row + Math.floor(x / block.width)
      brightness[cell] += value
      if (x && y) detail[cell] += Math.abs(value - before) + Math.abs(value - above[x])
      before = value
      above[x] = value
    }
  }
  const pixels = block.width * block.height
  // Half a pixel more, for what rounding leaves.
  const fits = (at: number, share: number, pixels: number) =>
    Math.abs(at - 0.5) <= (1 - Math.min(1, share)) / 2 + 0.5 / pixels
  let best = { x: 0.5, y: 0.5, distance: Infinity }
  for (let row = 0; row + 1 < rows; row++) {
    for (let column = 0; column + 1 < columns; column++) {
      const x = ((column + 1) * block.width) / width
      const y = ((row + 1) * block.height) / height
      if (!fits(x, around.width, width) || !fits(y, around.height, height)) continue
      const first = row * columns + column
      const cells = [first, first + 1, first + columns, first + columns + 1]
      const tones = cells.map((cell) => brightness[cell] / pixels)
      const mean = tones.reduce((sum, tone) => sum + tone, 0) / 4
      const edges = cells.reduce((sum, cell) => sum + detail[cell] / pixels, 0) / 4
      const distance =
        WEIGHT_OF_DETAIL * edges +
        Math.abs(mean - BEST_BRIGHTNESS) +
        (Math.max(...tones) - Math.min(...tones))
      if (distance < best.distance) best = { x, y, distance }
    }
  }
  return { x: best.x, y: best.y }
}

/** Whether nothing in it has a color, except for what saving as JPEG leaves behind. */
export function isGray({ data }: ImageData): boolean {
  for (let at = 0; at < data.length; at += 4)
    if (
      Math.max(data[at], data[at + 1], data[at + 2]) -
        Math.min(data[at], data[at + 1], data[at + 2]) >
      2
    )
      return false
  return true
}

function draw(
  bitmap: ImageBitmap,
  { width, height }: Size,
  from = { x: 0, y: 0, width: bitmap.width, height: bitmap.height }
): ImageData {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Could not get a canvas')
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, from.x, from.y, from.width, from.height, 0, 0, width, height)
  return context.getImageData(0, 0, width, height)
}

/** Loads a part from the preview, which is there at once but less sharp than the photo. */
export async function partOfPreview(
  key: string,
  url: string,
  photo: Size,
  wanted: Size,
  plain: boolean,
  signal: AbortSignal
): Promise<RawPart> {
  const response = await loadFile(url, { signal })
  if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: plain ? 'none' : 'default',
  })
  const size = {
    width: Math.min(photo.width, wanted.width),
    height: Math.min(photo.height, wanted.height),
  }
  const share = { width: size.width / photo.width, height: size.height / photo.height }
  const scale = Math.min(1, MEASURED / Math.max(bitmap.width, bitmap.height))
  const small = draw(bitmap, {
    width: Math.max(1, Math.round(bitmap.width * scale)),
    height: Math.max(1, Math.round(bitmap.height * scale)),
  })
  // The tiles show the middle of the part, and most of them about half of it.
  const seen = { width: share.width / 2, height: share.height / 2 }
  const place = placeForGrain(small, seen, share)
  const start = (at: number, part: number, whole: number) =>
    Math.max(0, Math.min(whole - part, Math.round(at * whole - part / 2)))
  const x = start(place.x, size.width, photo.width)
  const y = start(place.y, size.height, photo.height)
  const image = draw(bitmap, size, {
    x: (x / photo.width) * bitmap.width,
    y: (y / photo.height) * bitmap.height,
    width: share.width * bitmap.width,
    height: share.height * bitmap.height,
  })
  bitmap.close()
  return { key, image, photo: { ...photo, x, y }, developed: false }
}

/** The same part with all pixels of the photo, developed like the photo but without other edits. */
export async function sharpPart(
  assetId: string,
  { key, image, photo }: RawPart,
  development: object | null,
  signal: AbortSignal
): Promise<RawPart> {
  const file = await fetchPhotoPart(
    assetId,
    {
      x: Math.max(0, photo.x) / photo.width,
      y: Math.max(0, photo.y) / photo.height,
      width: image.width / photo.width,
      height: image.height / photo.height,
      photo_width: photo.width,
      adjustments: development,
    },
    signal
  )
  const bitmap = await createImageBitmap(file)
  const sharp = draw(bitmap, image)
  bitmap.close()
  return { key, image: sharp, photo, developed: true }
}
