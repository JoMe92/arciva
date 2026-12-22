import { useEffect, useRef, useState } from 'react'
import { getQuickFixClient } from './client'
import type { QuickFixAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'

type WorkerAsset = {
  id: string
  preview_url?: string | null
  thumb_url?: string | null
}

type RenderRequest = {
  asset: WorkerAsset
  url: string
  adjustments: QuickFixAdjustments
}

export type RenderedPreview = {
  assetId: string
  image: ImageData
}

/**
 * Renders Quick Fix adjustments in the WASM worker.
 *
 * Only the newest request matters: while one render is running, later requests
 * replace each other, so dragging a slider never builds up a queue. Photos
 * without adjustments are not sent to the worker at all.
 */
export function useQuickFixRenderer(
  asset: WorkerAsset | null,
  adjustments: QuickFixAdjustments | null
) {
  const [rendered, setRendered] = useState<RenderedPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  const pendingRef = useRef<RenderRequest | null>(null)
  const runningRef = useRef(false)
  const loadedUrlRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      pendingRef.current = null
    }
  }, [])

  const assetId = asset?.id ?? null
  const url = asset?.preview_url || asset?.thumb_url || null

  useEffect(() => {
    if (!asset || !url || !adjustments) {
      pendingRef.current = null
      return
    }
    pendingRef.current = { asset, url, adjustments }

    const run = async () => {
      if (runningRef.current) return
      runningRef.current = true
      setIsProcessing(true)
      try {
        while (pendingRef.current && mountedRef.current) {
          const request = pendingRef.current
          pendingRef.current = null
          try {
            const client = await getQuickFixClient()
            if (loadedUrlRef.current !== request.url) {
              loadedUrlRef.current = null
              const response = await fetch(request.url, { credentials: 'include' })
              if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
              const bitmap = await createImageBitmap(await response.blob())
              await client.setImage(bitmap, bitmap.width, bitmap.height)
              loadedUrlRef.current = request.url
            }
            const result = await client.render(null, 0, 0, request.adjustments)
            const pixels = new Uint8ClampedArray(result.imageBitmap as ArrayBuffer)
            if (!result.width || pixels.length !== result.width * result.height * 4) {
              throw new Error('Renderer returned an invalid image')
            }
            if (!mountedRef.current) return
            setRendered({
              assetId: request.asset.id,
              image: new ImageData(pixels, result.width, result.height),
            })
            setError(null)
          } catch (err) {
            // Reload the source next time in case the worker lost its image.
            loadedUrlRef.current = null
            console.error('Quick Fix render failed:', err)
            if (mountedRef.current) setError(err instanceof Error ? err.message : String(err))
          }
        }
      } finally {
        runningRef.current = false
        if (mountedRef.current) setIsProcessing(false)
      }
    }
    void run()
    // `asset` is rebuilt whenever photo data changes; its id and url identify the image.
  }, [assetId, url, adjustments])

  // Never show a render that belongs to another photo or to removed adjustments.
  const current = rendered && adjustments && rendered.assetId === assetId ? rendered : null
  return { rendered: current, isProcessing, error }
}
