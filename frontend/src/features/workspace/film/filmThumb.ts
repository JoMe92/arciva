import { createContext, useContext, useEffect, useState } from 'react'
import { createCropDraft } from '../cropUtils'
import { loadPixels } from '../layers/photoPixels'
import { createDefaultQuickFixState, renderedPayload, type QuickFixState } from '../quickFixState'
import { renderPixels } from '../worker/client'
import { developFilm, needsPlainValues } from './develop'
import { t } from '../../../shared/i18n'

/** The edits of a photo, for pictures that show a scan of film as a photo. */
export const FilmEditsContext = createContext<
  ((photoId: string) => QuickFixState | undefined) | null
>(null)

/** Enough for a long project. The oldest are made again when they are needed. */
const MOST_KEPT = 1000
const finished = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()

const keyOf = (src: string, { film, crop, geometry }: QuickFixState) =>
  JSON.stringify([
    src,
    film,
    crop,
    geometry.flipHorizontal,
    geometry.flipVertical,
    geometry.corners,
  ])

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
  const scan = await loadPixels(src, 512, needsPlainValues(film))
  scan.data.set(developFilm(scan.data, film))
  if (state.geometry.corners) return drawStraightened(scan, state)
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
  return urlOf(canvas)
}

async function urlOf(canvas: HTMLCanvasElement): Promise<string> {
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))
  if (!file) throw new Error(t('The browser could not store the picture'))
  return URL.createObjectURL(file)
}

/** A canvas cannot draw a perspective, but the renderer can. */
async function drawStraightened(photo: ImageData, { crop, geometry }: QuickFixState) {
  const framing = renderedPayload({ ...createDefaultQuickFixState(), crop, geometry }) ?? {}
  const image = await renderPixels(photo, '', framing, new AbortController().signal)
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return urlOf(canvas)
}

/** The picture of a scan that was made before, for places that cannot wait. */
export function finishedThumb(src: string | undefined, state: QuickFixState | undefined) {
  return src && state?.film ? finished.get(keyOf(src, state)) : undefined
}

/**
 * The small picture of a scan of film as a photo. Undefined while it is made, and null for
 * photos that are not developed. The grid draws its larger ones with all edits.
 */
export function useFilmThumb(
  photoId: string | undefined,
  src: string | undefined
): string | null | undefined {
  const edits = useContext(FilmEditsContext)
  const state = photoId ? edits?.(photoId) : undefined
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
