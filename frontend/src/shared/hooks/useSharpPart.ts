import { useEffect, useRef, useState } from 'react'
import { fetchPhotoPart } from '../api/assets'
import { t } from '../i18n'
import { useHoldsBack } from '../mobileData'

/** A part of a photo, as fractions of its width and height. */
export type PhotoPart = { x: number; y: number; width: number; height: number }

type SharpPart = PhotoPart & {
  url: string
  /** What the photo looked like. */
  key: string
  /** Width of the whole photo for which this part is sharp, in pixels of the screen. */
  photoWidth: number
  /** Shape of the whole photo, which a crop has changed. */
  ratio: number
}

/** Smaller photos have no more pixels than their preview. */
export const PREVIEW_LONG_EDGE = 2048

/** The photo has come to rest. */
const SETTLED_MS = 150
/** Loaded around the visible part, so that small movements need nothing new. */
const MARGIN = 0.2
/** Less than this cannot be seen. */
const TOLERANCE = 1.1

const covers = (outer: PhotoPart, inner: PhotoPart) =>
  outer.x <= inner.x + 1e-4 &&
  outer.y <= inner.y + 1e-4 &&
  outer.x + outer.width >= inner.x + inner.width - 1e-4 &&
  outer.y + outer.height >= inner.y + inner.height - 1e-4

export function withMargin({ x, y, width, height }: PhotoPart): PhotoPart {
  const left = Math.max(0, x - MARGIN * width)
  const top = Math.max(0, y - MARGIN * height)
  return {
    x: left,
    y: top,
    width: Math.min(1, x + (1 + MARGIN) * width) - left,
    height: Math.min(1, y + (1 + MARGIN) * height) - top,
  }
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
  enabled,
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
  enabled: boolean
  /** Whether a part is on its way. Always the same function. */
  onLoading?: (loading: boolean) => void
}): SharpPart | null {
  const [part, setPart] = useState<SharpPart | null>(null)
  // A part of the original, which nobody has asked for, must not cost mobile data.
  const holdsBack = useHoldsBack()
  const needed =
    enabled && !holdsBack && !!assetId && previewWidth > 0 && photoWidth > previewWidth * TOLERANCE
  const key = needed ? JSON.stringify([assetId, previewUrl, adjustments]) : ''
  const fits = part !== null && part.key === key
  const enough =
    !needed || (fits && covers(part, visible) && photoWidth <= part.photoWidth * TOLERANCE)
  const { x, y, width, height } = visible

  useEffect(() => {
    if (enough || !assetId) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      onLoading?.(true)
      const wanted = withMargin({ x, y, width, height })
      let url: string | undefined
      try {
        const file = await fetchPhotoPart(
          assetId,
          { ...wanted, photo_width: Math.ceil(photoWidth), adjustments },
          controller.signal
        )
        url = URL.createObjectURL(file)
        // Shown only when it is complete.
        const image = new Image()
        image.src = url
        await image.decode()
        if (controller.signal.aborted)
          throw new DOMException(t('Not needed any more'), 'AbortError')
        const ratio =
          (image.naturalWidth * wanted.height) / (image.naturalHeight * wanted.width) || 1
        setPart({ ...wanted, key, url, photoWidth, ratio })
      } catch {
        // The preview is good enough, and the next movement asks again.
        if (url) URL.revokeObjectURL(url)
      }
      if (!controller.signal.aborted) onLoading?.(false)
    }, SETTLED_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
      onLoading?.(false)
    }
  }, [enough, assetId, key, x, y, width, height, photoWidth, onLoading])

  const urlRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    const previous = urlRef.current
    urlRef.current = part?.url
    if (previous && previous !== part?.url) URL.revokeObjectURL(previous)
  }, [part])
  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    []
  )
  return needed && fits ? part : null
}
