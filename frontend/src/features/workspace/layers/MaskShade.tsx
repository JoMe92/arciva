import { useEffect, useRef } from 'react'
import type { QuickFixAdjustments } from '../worker/client'
import { renderLayerMask, type PhotoSource } from '../worker/client'

/** Seen well on most photos, and like the red of film masks. */
const SHADE = [230, 40, 30]
const STRENGTH = 0.55

/** Covers the photo in red where a layer applies. */
export function MaskShade({
  source,
  adjustments,
  index,
}: {
  source: PhotoSource
  adjustments: QuickFixAdjustments
  index: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { url, assetId } = source
  const wantedRef = useRef<{ adjustments: QuickFixAdjustments; index: number } | null>(null)
  const runningRef = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    wantedRef.current = { adjustments, index }
    const run = async () => {
      // Only the newest state matters, as for the photo itself.
      if (runningRef.current) return
      runningRef.current = true
      while (wantedRef.current) {
        const wanted = wantedRef.current
        wantedRef.current = null
        try {
          const mask = await renderLayerMask(
            { url, assetId },
            wanted.adjustments,
            wanted.index,
            new AbortController().signal
          )
          const canvas = canvasRef.current
          if (!canvas) break
          canvas.width = mask.width
          canvas.height = mask.height
          const image = new ImageData(mask.width, mask.height)
          for (let pixel = 0; pixel < mask.data.length; pixel++) {
            image.data.set(SHADE, pixel * 4)
            image.data[pixel * 4 + 3] = mask.data[pixel] * STRENGTH
          }
          canvas.getContext('2d')?.putImageData(image, 0, 0)
        } catch (error) {
          if (!signal.aborted) console.error('The mask could not be shown', error)
        }
      }
      runningRef.current = false
    }
    void run()
    return () => controller.abort()
  }, [url, assetId, adjustments, index])

  return (
    <canvas
      ref={canvasRef}
      data-testid="mask-shade"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}
