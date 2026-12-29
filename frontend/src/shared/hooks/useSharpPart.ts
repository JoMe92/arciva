import { useEffect, useRef, useState } from 'react'
import { fetchPhotoPart } from '../api/assets'
import { limitedConnection } from '../imageConnection'
import { mayLoadAhead, useHoldsBack } from '../mobileData'

/** A part of a photo, as fractions of its width and height. */
export type PhotoPart = { x: number; y: number; width: number; height: number }

type SharpPart = PhotoPart & {
  url: string
  visible: PhotoPart
  fast: boolean
  requestedAt: number
  loadPart?: typeof fetchPhotoPart
  /** What the photo looked like. */
  key: string
  /** Width of the whole photo for which this part is sharp, in pixels of the screen. */
  photoWidth: number
  /** Shape of the whole photo, which a crop has changed. */
  ratio: number
  /** Its own size. */
  pixels: { width: number; height: number }
}

/** Smaller photos have no more pixels than their preview. */
export const PREVIEW_LONG_EDGE = 2048

/** The photo has come to rest. */
const SETTLED_MS = 150
/** The same for a slider that is still held. Each rest costs the server a picture. */
const HELD_MS = 350
/** Loaded around the visible part, so that small movements need nothing new. */
const MARGIN = 0.05
// Keep the old 40% total reserve only along the axis of a pan, mostly ahead.
const AHEAD = 0.35
// Repeated steps just over 5% would each cost a new request on a slow connection.
const SHORT_AHEAD = 0.2
/** The preview may be enlarged by this, except at 100 %. */
const TOLERANCE = 1.1

const covers = (outer: PhotoPart, inner: PhotoPart) =>
  outer.x <= inner.x + 1e-4 &&
  outer.y <= inner.y + 1e-4 &&
  outer.x + outer.width >= inner.x + inner.width - 1e-4 &&
  outer.y + outer.height >= inner.y + inner.height - 1e-4

export function withMargin(
  { x, y, width, height }: PhotoPart,
  previous?: PhotoPart,
  fast = false
): PhotoPart {
  const dx = previous ? (x - previous.x) / width : 0
  const dy = previous ? (y - previous.y) / height : 0
  // A new scale or a jump to a different area says nothing about the next movement.
  const pan =
    previous &&
    width === previous.width &&
    height === previous.height &&
    Math.max(Math.abs(dx), Math.abs(dy)) < 1
  const diagonal = Math.min(Math.abs(dx), Math.abs(dy)) > MARGIN
  const ahead = fast && !diagonal ? AHEAD : SHORT_AHEAD
  const border = (movement: number) => (pan && movement > MARGIN ? ahead : MARGIN)
  const left = Math.max(0, x - border(-dx) * width)
  const top = Math.max(0, y - border(-dy) * height)
  return {
    x: left,
    y: top,
    width: Math.min(1, x + (1 + border(dx)) * width) - left,
    height: Math.min(1, y + (1 + border(dy)) * height) - top,
  }
}

/** A part that begins and ends between two pixels of a photo with this size. */
export function onPixels(part: PhotoPart, width: number, height: number): PhotoPart {
  const span = (start: number, length: number, pixels: number) => {
    const from = Math.floor(start * pixels + 1e-6) / pixels
    return [from, Math.min(1, Math.ceil((start + length) * pixels - 1e-6) / pixels) - from]
  }
  const [x, w] = span(part.x, part.width, width)
  const [y, h] = span(part.y, part.height, height)
  return { x, y, width: w, height: h }
}

// Keep Android's PhotoRegion output below 20 MiB, even after rounding up to
// pixel boundaries. Give up the extra pan area before any visible detail.
function phoneArea(area: PhotoPart, wanted: PhotoPart, width: number, height: number) {
  const scale = Math.ceil(width - 1e-3) / width
  const fits = (rect: PhotoPart) => {
    const w = Math.round(rect.width * width * scale)
    const h = Math.round(rect.height * height * scale)
    return w <= 8192 && h <= 8192 && w * h <= 5 * 1024 ** 2
  }
  if (fits(wanted)) return wanted
  for (const fraction of [0.5, 0.25]) {
    const between = (from: number, to: number) => from + fraction * (to - from)
    const reduced = onPixels(
      {
        x: between(area.x, wanted.x),
        y: between(area.y, wanted.y),
        width: between(area.width, wanted.width),
        height: between(area.height, wanted.height),
      },
      width,
      height
    )
    if (fits(reduced)) return reduced
  }
  return onPixels(area, width, height)
}

/**
 * The visible part of a photo with all its pixels, once it is magnified beyond its
 * preview. Null while there is none that fits, so that the preview shows.
 */
export function useSharpPart({
  assetId,
  previewUrl,
  previewWidth,
  adjustments,
  visible,
  photoWidth,
  photoHeight,
  fullWidth = 0,
  held = false,
  enabled,
  loadPart,
  onLoading,
}: {
  assetId: string | undefined
  /** Changes with the content of the photo, for example when it is turned. */
  previewUrl: string | null | undefined
  /** Pixels of the preview, or 0 if it has not been loaded yet. */
  previewWidth: number
  adjustments: object | null
  visible: PhotoPart
  /** Width of the whole photo on the screen, in its pixels. */
  photoWidth: number
  photoHeight: number
  /** Pixels that the finished photo has, or 0 if nobody knows. */
  fullWidth?: number
  /** Whether a slider is held that changes the photo. */
  held?: boolean
  enabled: boolean
  /** Only for an original on this device. Never falls back to the network. */
  loadPart?: typeof fetchPhotoPart
  /** Whether a part is on its way. Always the same function. */
  onLoading?: (loading: boolean) => void
}): SharpPart | null {
  const [part, setPart] = useState<SharpPart | null>(null)
  // A part of the original, which nobody has asked for, must not cost mobile data.
  const holdsBack = useHoldsBack()
  const needed =
    enabled &&
    (!holdsBack || !!loadPart) &&
    !!assetId &&
    previewWidth > 0 &&
    (photoWidth > previewWidth * TOLERANCE ||
      (fullWidth > previewWidth && photoWidth > fullWidth - 0.5))
  // More pixels than it has do not make it sharper.
  const sharpWidth = fullWidth ? Math.min(photoWidth, fullWidth) : photoWidth
  const sharpHeight = (photoHeight * sharpWidth) / photoWidth
  const key = needed ? JSON.stringify([assetId, previewUrl, adjustments]) : ''
  const fits = part !== null && part.key === key && part.loadPart === loadPart
  // Do not retain the last large blob after zooming out or changing photos.
  if (part && !fits) setPart(null)
  const enough =
    !needed || (fits && covers(part, visible) && Math.abs(sharpWidth - part.photoWidth) < 0.5)
  const { x, y, width, height } = visible
  // Not a reason to ask again: the part that is on its way stays right when the slider is released.
  const heldRef = useRef(held)
  useEffect(() => {
    heldRef.current = held
  }, [held])

  useEffect(() => {
    if (enough || !assetId) return
    const requestedAt = performance.now()
    const controller = new AbortController()
    const timer = setTimeout(
      async () => {
        onLoading?.(true)
        const area = { x, y, width, height }
        const previous = fits && Math.abs(sharpWidth - part.photoWidth) < 0.5 ? part : null
        const extend = previous?.fast && (!!loadPart || (!limitedConnection() && mayLoadAhead()))
        const expanded = onPixels(
          withMargin(area, previous?.visible, extend),
          sharpWidth,
          sharpHeight
        )
        const wanted = loadPart ? phoneArea(area, expanded, sharpWidth, sharpHeight) : expanded
        let url: string | undefined
        try {
          const start = performance.now()
          const file = await (loadPart ?? fetchPhotoPart)(
            assetId,
            { ...wanted, photo_width: Math.ceil(sharpWidth - 1e-3), adjustments },
            controller.signal
          )
          controller.signal.throwIfAborted()
          // Include the server time. Even with good Wi-Fi, a busy server needs less work.
          const fast = performance.now() - start <= SETTLED_MS
          url = URL.createObjectURL(file)
          // Shown only when it is complete.
          const image = new Image()
          image.src = url
          await image.decode()
          controller.signal.throwIfAborted()
          const ratio =
            (image.naturalWidth * wanted.height) / (image.naturalHeight * wanted.width) || 1
          const pixels = { width: image.naturalWidth, height: image.naturalHeight }
          setPart({
            ...wanted,
            key,
            url,
            photoWidth: sharpWidth,
            ratio,
            pixels,
            visible: area,
            requestedAt,
            fast,
            loadPart,
          })
        } catch {
          // The preview is good enough, and the next movement asks again.
          if (url) URL.revokeObjectURL(url)
        }
        if (!controller.signal.aborted) onLoading?.(false)
      },
      heldRef.current ? HELD_MS : SETTLED_MS
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
      onLoading?.(false)
    }
  }, [
    enough,
    assetId,
    key,
    fits,
    part,
    loadPart,
    x,
    y,
    width,
    height,
    sharpWidth,
    sharpHeight,
    onLoading,
  ])

  const urlRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    const previous = urlRef.current
    urlRef.current = part?.url
    if (previous && previous !== part?.url) URL.revokeObjectURL(previous)
    if (part && previous !== part.url && performance.measure) {
      // One local User Timing entry, from the last change through the React commit.
      // Keep filenames, IDs and edits out of performance traces.
      try {
        performance.clearMeasures('arciva.zoom.detail')
        performance.measure('arciva.zoom.detail', { start: part.requestedAt })
      } catch {
        // Older WebViews may only support named start marks.
      }
    }
  }, [part])
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    []
  )
  return needed && fits ? part : null
}
