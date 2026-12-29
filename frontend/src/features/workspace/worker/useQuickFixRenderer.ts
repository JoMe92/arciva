import { useEffect, useRef, useState } from 'react'
import { loadPhoto, renderPhoto } from './client'
import { pauseFor } from '../passing'
import { renderThumb } from './useThumbRender'
import type { QuickFixAdjustments } from '@JoMe92/quickfix-renderer/quickfix_renderer.js'

type WorkerAsset = {
  id: string
  preview_url?: string | null
  thumb_url?: string | null
  /** A small file with the same colors, which is here already. */
  small_url?: string | null
}

type RenderRequest = {
  asset: WorkerAsset
  url: string
  adjustments: QuickFixAdjustments
  draft: boolean
}

/** A slider that rests, although it is still held, shows the photo in full quality. */
const REST_MS = 350
/** Photos that the user only passes by are not loaded ahead. */
const LOAD_AHEAD_MS = 150

export type RenderedPreview = {
  assetId: string
  image: ImageData
  /** What it shows, which is behind the newest edits while a slider moves. */
  adjustments: QuickFixAdjustments
  /** The first small one of a photo. The whole one follows. */
  first: boolean
}

/**
 * Renders Quick Fix adjustments in the WASM worker.
 *
 * Only the newest request matters: while one render is running, later requests
 * replace each other, so dragging a slider never builds up a queue. The first
 * picture of a photo is a small one, which is there much sooner. Photos
 * without adjustments are not sent to the worker, unless `editing` says that
 * adjustments are likely to follow.
 */
export function useQuickFixRenderer(
  asset: WorkerAsset | null,
  adjustments: QuickFixAdjustments | null,
  draft = false,
  editing = false
) {
  const [rendered, setRendered] = useState<RenderedPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)

  const pendingRef = useRef<RenderRequest | null>(null)
  const runningRef = useRef(false)
  /** The photo that has a picture already. */
  const drawnRef = useRef<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const assetId = asset?.id ?? null
  // The photo that has been left is not loaded to its end.
  useEffect(() => {
    const controller = new AbortController()
    abortRef.current = controller
    return () => {
      controller.abort()
      pendingRef.current = null
      runningRef.current = false
    }
  }, [assetId])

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
        const { id: assetId, small_url } = request.asset
        const first = !request.draft && drawnRef.current !== assetId
        const small = first || request.draft
        try {
          const image =
            first && small_url
              ? // Without it, the whole one is the first.
                await renderThumb(assetId, small_url, request.adjustments, signal).catch(() => null)
              : await renderPhoto({ url: request.url, assetId }, request.adjustments, signal, small)
          if (signal.aborted) return
          drawnRef.current = assetId
          if (first) pendingRef.current ??= request
          if (!image) continue
          setRendered({
            assetId,
            image,
            adjustments: request.adjustments,
            first,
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
    const pause = pauseFor(asset.id)
    const start = pause ? setTimeout(() => void run(), pause) : undefined
    if (!pause) void run()
    if (!draft) return () => clearTimeout(start)
    const timer = setTimeout(() => {
      pendingRef.current = { asset, url, adjustments, draft: false }
      void run()
    }, REST_MS)
    return () => {
      clearTimeout(start)
      clearTimeout(timer)
    }
    // `asset` is rebuilt whenever photo data changes; its id and url identify the image.
  }, [assetId, url, adjustments, draft])

  const adjustmentsRef = useRef(adjustments)
  useEffect(() => {
    adjustmentsRef.current = adjustments
  }, [adjustments])

  // Goes on when a slider starts to move, as its first render needs the same photo.
  useEffect(() => {
    if (!editing || !assetId || !url) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      // A photo with adjustments is loaded by its render.
      if (adjustmentsRef.current) return
      loadPhoto({ url, assetId }, controller.signal).catch(() => {
        // The first render tries again and reports the error.
      })
    }, LOAD_AHEAD_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [assetId, url, editing])

  // Never show a render that belongs to another photo or to removed adjustments.
  const current = rendered && adjustments && rendered.assetId === assetId ? rendered : null
  return { rendered: current, isProcessing, error }
}
