import { developFilm, needsPlainValues } from '../film/develop'
import type { FilmState } from '../film/types'
import { t } from '../../../shared/i18n'
import { loadFile } from '../../../shared/api/files'

type Loaded = { key: string; image: Promise<ImageData> }
let last: Loaded | null = null

/**
 * The pixels of a preview, at most `edge` wide and high, developed if it is a scan of `film`.
 * The last ones are kept.
 */
export function photoPixels(
  url: string,
  edge: number,
  film?: FilmState | null
): Promise<ImageData> {
  const key = JSON.stringify([url, edge, film ?? null])
  if (last?.key === key) return last.image
  const image = loadPixels(url, edge, needsPlainValues(film)).then((scan) => {
    if (film) scan.data.set(developFilm(scan.data, film))
    return scan
  })
  const loaded = { key, image }
  last = loaded
  image.catch(() => {
    if (last === loaded) last = null
  })
  return image
}

/** With `plain`, the values are those in the file, whatever its color profile says. */
export async function loadPixels(url: string, edge: number, plain = false): Promise<ImageData> {
  const response = await loadFile(url)
  if (!response.ok)
    throw new Error(t('Failed to fetch image ({status})', { status: response.status }))
  const colorSpaceConversion = plain ? 'none' : 'default'
  return bitmapPixels(
    await createImageBitmap(await response.blob(), { colorSpaceConversion }),
    edge
  )
}

export function bitmapPixels(bitmap: ImageBitmap, edge = Infinity): ImageData {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error(t('The browser has no canvas'))
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** The mean color around a place, from 0 to 1. */
export function colorAt(
  { data, width, height }: ImageData,
  [u, v]: [number, number]
): [number, number, number] {
  const [x, y] = [Math.floor(u * width), Math.floor(v * height)]
  const sum = [0, 0, 0]
  let count = 0
  for (let row = Math.max(0, y - 2); row <= Math.min(height - 1, y + 2); row++) {
    for (let column = Math.max(0, x - 2); column <= Math.min(width - 1, x + 2); column++) {
      const at = (row * width + column) * 4
      for (let color = 0; color < 3; color++) sum[color] += data[at + color]
      count++
    }
  }
  return sum.map((value) => Number((value / Math.max(1, count) / 255).toFixed(4))) as [
    number,
    number,
    number,
  ]
}
