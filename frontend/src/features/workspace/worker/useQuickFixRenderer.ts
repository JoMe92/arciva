import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { loadPhoto, renderPhoto } from './client'
import { ImageHistory } from '../../../shared/recentImages'
import { registerOpenPhoto } from './previewMemory'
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
  const { account } = useContext(ImageHistory)
  const [rendered, setRendered] = useState<(RenderedPreview & { source: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const drawnRef = useRef<string | null>(null)
  const pending = useRef<AbortController | null>(null)
  const drawing = useRef(false)
  const next = useRef<(() => void) | null>(null)
  const assetId = asset?.id ?? null
  const url = asset?.preview_url || asset?.thumb_url || null
  const smallUrl = asset?.small_url
  const source = JSON.stringify([account, assetId, url])

  useLayoutEffect(() => {
    if (assetId && url) return registerOpenPhoto({ assetId, url, account })
  }, [assetId, url, account])

  useEffect(() => {
    return () => {
      pending.current?.abort()
      pending.current = null
      drawing.current = false
      next.current = null
      drawnRef.current = null
    }
  }, [source])

  useEffect(() => {
    if (!assetId || !url || !adjustments) {
      pending.current?.abort()
      pending.current = null
      drawing.current = false
      next.current = null
      setIsProcessing(false)
      setError(null)
      return
    }

    const run = async (moving: boolean) => {
      // Finish the frame already inside WASM so a continuous drag still paints.
      // Only the latest position gets the following turn.
      if (drawing.current) {
        next.current = () => void run(moving)
        return
      }
      const previous = pending.current
      const controller = new AbortController()
      pending.current = controller
      const { signal } = controller
      setIsProcessing(true)
      try {
        const needsFirst = !moving && drawnRef.current !== source
        for (const first of needsFirst ? [true, false] : [false]) {
          const image =
            first && smallUrl
              ? renderThumb(assetId, smallUrl, adjustments, signal, account).catch(() => null)
              : renderPhoto({ url, assetId, account }, adjustments, signal, first || moving, () => {
                  drawing.current = true
                })
          // Subscribe to common inputs before releasing the previous slider position.
          previous?.abort()
          const result = await image
          if (signal.aborted) return
          drawnRef.current = source
          if (result) {
            setRendered({ source, assetId, image: result, adjustments, first })
            setError(null)
          }
          if (next.current) break
          drawing.current = false
        }
      } catch (err) {
        if (signal.aborted) return
        console.error('Quick Fix render failed:', err)
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        if (pending.current === controller) {
          pending.current = null
          drawing.current = false
          const follow = next.current
          next.current = null
          if (follow) follow()
          else setIsProcessing(false)
        }
      }
    }
    const pause = pauseFor(assetId)
    const start = pause ? setTimeout(() => void run(draft), pause) : undefined
    if (!pause) void run(draft)
    const timer = draft ? setTimeout(() => void run(false), REST_MS) : undefined
    return () => {
      clearTimeout(start)
      clearTimeout(timer)
    }
  }, [source, smallUrl, adjustments, draft])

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
      loadPhoto({ url, assetId, account }, controller.signal).catch(() => {
        // The first render tries again and reports the error.
      })
    }, LOAD_AHEAD_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [source, editing])

  // Never show a render that belongs to another photo or to removed adjustments.
  const current = rendered && adjustments && rendered.source === source ? rendered : null
  return { rendered: current, isProcessing, error }
}
