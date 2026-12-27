import { fetchPhotoPart } from '../../../shared/api/assets'
import { loadFile } from '../../../shared/api/files'
import type { PhotoPart } from '../worker/grainSamples'

/** Where a photo shows its grain best, as the middle of a part. */
type Place = { x: number; y: number }

export type Size = { width: number; height: number }
/** A part before it has the edits. `developed` says whether the server already did that. */
export type RawPart = PhotoPart & { developed: boolean }

const PLACES = 7
/** Grain is strongest in middle gray, and even areas do not hide it. */
const BEST_BRIGHTNESS = 0.45
const BEST_CONTRAST = 0.04

/** A place with middle brightness and few details. `width` is that of the part, from 0 to 1. */
export function placeForGrain({ data, width, height }: ImageData, part: Size): Place {
  const [w, h] = [
    Math.min(width, Math.max(3, Math.round(part.width * width))),
    Math.min(height, Math.max(3, Math.round(part.height * height))),
  ]
  let best = { x: 0.5, y: 0.5, distance: Infinity }
  for (let row = 0; row < PLACES; row++) {
    for (let column = 0; column < PLACES; column++) {
      const left = Math.round((column / (PLACES - 1)) * (width - w))
      const top = Math.round((row / (PLACES - 1)) * (height - h))
      let [sum, squares] = [0, 0]
      for (let y = top; y < top + h; y++) {
        for (let x = left; x < left + w; x++) {
          const at = 4 * (y * width + x)
          const value = (0.3 * data[at] + 0.59 * data[at + 1] + 0.11 * data[at + 2]) / 255
          sum += value
          squares += value * value
        }
      }
      const mean = sum / (w * h)
      const contrast = Math.sqrt(Math.max(0, squares / (w * h) - mean * mean))
      const distance = Math.abs(mean - BEST_BRIGHTNESS) + 2 * Math.abs(contrast - BEST_CONTRAST)
      if (distance < best.distance)
        best = { x: (left + w / 2) / width, y: (top + h / 2) / height, distance }
    }
  }
  return { x: best.x, y: best.y }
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
  const scale = 256 / Math.max(bitmap.width, bitmap.height)
  const small = draw(bitmap, {
    width: Math.max(1, Math.round(bitmap.width * scale)),
    height: Math.max(1, Math.round(bitmap.height * scale)),
  })
  const place = placeForGrain(small, share)
  const x = Math.round((place.x - share.width / 2) * photo.width)
  const y = Math.round((place.y - share.height / 2) * photo.height)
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
