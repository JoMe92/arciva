import { createContext, useContext, useEffect, useState } from 'react'
import { createCropDraft } from '../cropUtils'
import { loadPixels } from '../layers/photoPixels'
import type { QuickFixState } from '../quickFixState'
import { developFilm, needsPlainValues } from './develop'

/** The edits of a photo, for pictures that show a scan of film as a photo. */
export const FilmEditsContext = createContext<
  ((photoId: string) => QuickFixState | undefined) | null
>(null)

/** Enough for a long project. The oldest are made again when they are needed. */
const MOST_KEPT = 1000
const finished = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()

const keyOf = (src: string, { film, crop, geometry }: QuickFixState) =>
  JSON.stringify([src, film, crop, geometry.flipHorizontal, geometry.flipVertical])

function keep(key: string, url: string) {
  finished.set(key, url)
  if (finished.size <= MOST_KEPT) return
  const [oldest, old] = finished.entries().next().value!
  finished.delete(oldest)
  URL.revokeObjectURL(old)
}

/** The developed and cropped picture as a JPEG. Finer edits are too small to be seen. */
async function drawThumb(src: string, state: QuickFixState): Promise<string> {
  const film = state.film!
  const scan = await loadPixels(src, 1024, needsPlainValues(film))
  scan.data.set(developFilm(scan.data, film))
  const whole = document.createElement('canvas')
  whole.width = scan.width
  whole.height = scan.height
  whole.getContext('2d')!.putImageData(scan, 0, 0)

  const { frame } = createCropDraft('', state.crop, scan.width / scan.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(frame.width * scan.width))
  canvas.height = Math.max(1, Math.round(frame.height * scan.height))
  const context = canvas.getContext('2d')!
  // The photo turns around its centre, counterclockwise, before the frame is cut out.
  context.translate(scan.width * (0.5 - frame.x), scan.height * (0.5 - frame.y))
  context.rotate((-state.crop.rotation * Math.PI) / 180)
  const { flipHorizontal, flipVertical } = state.geometry
  context.scale(flipHorizontal ? -1 : 1, flipVertical ? -1 : 1)
  context.drawImage(whole, -scan.width / 2, -scan.height / 2)
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))
  if (!file) throw new Error('The browser could not store the picture')
  return URL.createObjectURL(file)
}

/** The smallest file that is sharp at `width` pixels of the page. */
function fileForWidth(src: string, srcSet: string | undefined, width: number): string {
  const wanted = width * (window.devicePixelRatio || 1)
  const files = (srcSet ?? '')
    .split(', ')
    .map((entry) => entry.trim().split(/\s+/))
    .filter((entry) => entry.length === 2)
    .map(([url, size]) => ({ url, size: parseInt(size, 10) }))
    .sort((a, b) => a.size - b.size)
  return (files.find(({ size }) => size >= wanted) ?? files.at(-1))?.url ?? src
}

/** The picture of a scan that was made before, for places that cannot wait. */
export function finishedThumb(src: string | undefined, state: QuickFixState | undefined) {
  return src && state?.film ? finished.get(keyOf(src, state)) : undefined
}

/**
 * The picture of a scan of film as a photo. Undefined while it is made, and null for photos
 * that are not developed.
 */
export function useFilmThumb(
  photoId: string,
  file: string | undefined,
  files: string | undefined,
  /** On the page. */
  width: number
): string | null | undefined {
  const state = useContext(FilmEditsContext)?.(photoId)
  // Only the picture of the scan is shown, and its contrast shows the flaws of small files.
  const needed = (1.2 * width) / (state?.crop.rect?.width ?? 1)
  const src = file && fileForWidth(file, files, needed)
  const key = src && state?.film ? keyOf(src, state) : null
  const [made, setMade] = useState<{ key: string; url: string | null } | null>(null)
  const known = key ? (finished.get(key) ?? (made?.key === key ? made.url : undefined)) : null

  useEffect(() => {
    if (!key || !src || !state?.film || known !== undefined) return
    let current = true
    // One after the other, so that scrolling through a roll stays smooth.
    queue = queue.then(async () => {
      if (!current) return
      let url: string | null = finished.get(key) ?? null
      try {
        if (!url) {
          url = await drawThumb(src, state)
          keep(key, url)
        }
      } catch (error) {
        console.error('A scan could not be developed', error)
      }
      if (current) setMade({ key, url })
    })
    return () => {
      current = false
    }
    // `key` stands for everything in `state` that matters here.
  }, [key, known, src])

  return known
}
