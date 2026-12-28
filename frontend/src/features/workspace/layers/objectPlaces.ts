import { fetchEditImage } from '../../../shared/api/editImages'
import { decodePng } from '../../../shared/png'
import { resample } from '../models/masks'
import type { ImageMask } from './types'

/** Masks with one byte for each pixel. From here on, a pixel belongs to the object. */
const INSIDE = 128
/** Of all pixels of the photo. Less is no object, but what is left at an edge. */
const LEAST = 0.0002

export type Size = { width: number; height: number }

export const isInside = (mask: Uint8Array, { width, height }: Size, [u, v]: [number, number]) => {
  const x = Math.min(width - 1, Math.floor(u * width))
  const y = Math.min(height - 1, Math.floor(v * height))
  return mask[y * width + x] >= INSIDE
}

/** Adding never takes anything away, and taking away never adds anything. */
export const withObject = (before: Uint8Array | null, found: Uint8Array, adds: boolean) =>
  before
    ? before.map((value, at) =>
        adds ? Math.max(value, found[at]) : Math.min(value, 255 - found[at])
      )
    : found

export const isEmpty = (mask: Uint8Array) => {
  let inside = 0
  for (const value of mask) if (value >= INSIDE) inside++
  return inside < mask.length * LEAST
}

/** Turns a mask clockwise, as the photo was turned after the mask was stored. */
export function turned(mask: Uint8Array, { width, height }: Size, quarters: number) {
  const turns = ((quarters % 4) + 4) % 4
  const size = turns % 2 ? { width: height, height: width } : { width, height }
  if (!turns) return { mask, ...size }
  const result = new Uint8Array(mask.length)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [toX, toY] =
        turns === 1
          ? [height - 1 - y, x]
          : turns === 2
            ? [width - 1 - x, height - 1 - y]
            : [y, width - 1 - x]
      result[toY * size.width + toX] = mask[y * width + x]
    }
  return { mask: result, ...size }
}

/** The mask of an object that was stored before, as large as the photo is now. */
export async function storedMask(
  assetId: string,
  { image, quarters }: ImageMask,
  size: Size,
  signal: AbortSignal
): Promise<Uint8Array> {
  const stored = await decodePng(await fetchEditImage(assetId, image, signal))
  const values = new Uint8Array(stored.width * stored.height)
  for (let at = 0; at < values.length; at++) values[at] = stored.data[at * 4]
  const upright = turned(values, stored, quarters)
  return upright.width === size.width && upright.height === size.height
    ? upright.mask
    : resample(upright.mask, [upright.width, upright.height], [size.width, size.height])
}
