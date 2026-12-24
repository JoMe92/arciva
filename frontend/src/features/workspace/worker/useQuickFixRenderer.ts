import { useEffect, useRef, useState } from 'react'
import { renderPhoto } from './client'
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
  draft: boolean
}

export type RenderedPreview = {
  assetId: string
  image: ImageData
  cropped: boolean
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
  adjustments: QuickFixAdjustments | null,
  draft = false
) {
  const [rendered, setRendered] = useState<RenderedPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  const pendingRef = useRef<RenderRequest | null>(null)
  const runningRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    abortRef.current = controller
    return () => {
      controller.abort()
      pendingRef.current = null
      runningRef.current = false
    }
  }, [])

  const assetId = asset?.id ?? null
  const url = asset?.preview_url || asset?.thumb_url || null

  useEffect(() => {
    if (!asset || !url || !adjustments) {
      pendingRef.current = null
      return
    }
    pendingRef.current = { asset, url, adjustments, draft }

    const signal = abortRef.current?.signal
    if (!signal) return

    const run = async () => {
      if (runningRef.current) return
      runningRef.current = true
      setIsProcessing(true)
      while (pendingRef.current && !signal.aborted) {
        const request = pendingRef.current
        pendingRef.current = null
        try {
          const image = await renderPhoto(
            { url: request.url, assetId: request.asset.id },
            request.adjustments,
            signal,
            request.draft
          )
          if (signal.aborted) return
          setRendered({
            assetId: request.asset.id,
            image,
            cropped: Boolean(request.adjustments.crop),
          })
          setError(null)
        } catch (err) {
          if (signal.aborted) return
          console.error('Quick Fix render failed:', err)
          setError(err instanceof Error ? err.message : String(err))
        }
      }
      if (signal.aborted) return
      runningRef.current = false
      setIsProcessing(false)
    }
    void run()
    // `asset` is rebuilt whenever photo data changes; its id and url identify the image.
  }, [assetId, url, adjustments, draft])

  // Never show a render that belongs to another photo or to removed adjustments.
  const current = rendered && adjustments && rendered.assetId === assetId ? rendered : null
  return { rendered: current, isProcessing, error }
}
