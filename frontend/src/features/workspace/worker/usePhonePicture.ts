import { useContext, useEffect, useState } from 'react'
import { renderedPayload, type QuickFixState } from '../quickFixState'
import type { Photo } from '../types'
import { ImageHistory } from '../../../shared/recentImages'
import { renderPhoto } from './client'

/**
 * The address of a photo that only the phone has, with its edits. No server makes this picture.
 * Null for all other photos, without edits, and until it is ready.
 */
export function usePhonePicture(photo: Photo, state: QuickFixState | null | undefined) {
  const { account } = useContext(ImageHistory)
  const [picture, setPicture] = useState<{ of: string; url: string } | null>(null)
  const adjustments =
    photo.onPhone && photo.type !== 'VIDEO' && state ? renderedPayload(state) : null
  const source = photo.previewSrc
  const wanted =
    adjustments && source ? JSON.stringify([source, adjustments, account, photo.id]) : null
  useEffect(() => {
    if (!wanted) return
    const [url, edits] = JSON.parse(wanted)
    const stop = new AbortController()
    let made: string | null = null
    renderPhoto({ url, assetId: photo.id, account }, edits, stop.signal)
      .then(async (pixels) => {
        if (stop.signal.aborted) return
        const canvas = document.createElement('canvas')
        canvas.width = pixels.width
        canvas.height = pixels.height
        canvas.getContext('2d')?.putImageData(pixels, 0, 0)
        const blob = await new Promise<Blob | null>((done) =>
          canvas.toBlob(done, 'image/jpeg', 0.92)
        )
        if (!blob || stop.signal.aborted) return
        made = URL.createObjectURL(blob)
        setPicture({ of: wanted, url: made })
      })
      // The photo without its edits stays.
      .catch((error) => stop.signal.aborted || console.error('The edits could not be shown', error))
    return () => {
      stop.abort()
      if (made) URL.revokeObjectURL(made)
    }
  }, [wanted, photo.id])
  return wanted && picture?.of === wanted ? picture.url : null
}
