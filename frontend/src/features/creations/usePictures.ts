import { useEffect, useMemo, useRef, useState } from 'react'
import type { CreationAsset } from '../../shared/api/creations'
import { profilePreviewUrl } from '../../shared/api/profiles'
import { developmentOf, quickFixStateFromApi, renderedPayload } from '../workspace/quickFixState'
import { renderPhoto } from '../workspace/worker/client'
import { t } from '../../shared/i18n'

/** With more photos on a page, smaller pictures are sharp enough and save memory. */
const FEW_PHOTOS = 6
const SMALL_EDGE = 1024

async function toPicture(image: ImageData, longEdge: number): Promise<string> {
  const scale = Math.min(1, longEdge / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error(t('Could not get canvas context'))
  const bitmap = await createImageBitmap(image)
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9)
  )
  if (!blob) throw new Error(t('The canvas could not be saved'))
  return URL.createObjectURL(blob)
}

/** Pictures of photos with their edits. Until one is rendered, the photo is shown without. */
export function usePictures(photos: CreationAsset[]): Record<string, string | null> {
  const [rendered, setRendered] = useState<Record<string, string>>({})
  const kept = useRef(new Map<string, string>())
  const few = photos.length <= FEW_PHOTOS

  const plans = useMemo(
    () =>
      photos.map((photo) => {
        const state = quickFixStateFromApi(photo.edits?.quick_fix ?? null)
        const preview = photo.raw
          ? profilePreviewUrl(photo.preview_url, developmentOf(state))
          : photo.preview_url
        const payload = state && preview ? renderedPayload(state) : null
        return {
          id: photo.id,
          preview,
          payload,
          plain: (few ? preview : (photo.grid_url ?? preview)) ?? photo.thumb_url,
          key: `${few} ${preview} ${JSON.stringify(payload)}`,
        }
      }),
    [photos, few]
  )

  useEffect(() => {
    const controller = new AbortController()
    const work = async () => {
      // One after another: each photo needs much memory while it is rendered.
      for (const { id, preview, payload, key } of plans) {
        if (!payload || !preview || kept.current.has(`${id} ${key}`)) continue
        try {
          const image = await renderPhoto({ url: preview, assetId: id }, payload, controller.signal)
          const url = await toPicture(image, few ? Infinity : SMALL_EDGE)
          kept.current.set(`${id} ${key}`, url)
          if (controller.signal.aborted) return
          setRendered((before) => ({ ...before, [`${id} ${key}`]: url }))
        } catch (error) {
          if (controller.signal.aborted) return
          // The finished file is made by the server, so the page can still be used.
          console.error('Failed to render a photo of the draft', error)
        }
      }
    }
    void work()
    return () => controller.abort()
  }, [plans, few])

  useEffect(() => {
    const urls = kept.current
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls.clear()
    }
  }, [])

  return useMemo(
    () =>
      Object.fromEntries(
        plans.map(({ id, key, plain }) => [id, rendered[`${id} ${key}`] ?? plain])
      ),
    [plans, rendered]
  )
}
