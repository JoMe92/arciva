import { useEffect, useRef } from 'react'
import type { QuickFixAdjustments } from '../worker/client'
import { renderLayerMask, type PhotoSource } from '../worker/client'
import { MASK_COLORS, type MaskColor } from './maskDisplay'

const STRENGTH = 0.55

/** Covers the photo in a color where a layer applies. */
export function MaskShade({
  source,
  adjustments,
  index,
  color,
}: {
  source: PhotoSource
  adjustments: QuickFixAdjustments
  index: number
  color: MaskColor
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { url, assetId } = source
  const wantedRef = useRef<{ adjustments: QuickFixAdjustments; index: number } | null>(null)
  const runningRef = useRef(false)
  const colorRef = useRef(color)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    wantedRef.current = { adjustments, index }
    colorRef.current = color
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
          const shade = MASK_COLORS.find(({ value }) => value === colorRef.current)!.rgb
          const image = new ImageData(mask.width, mask.height)
          for (let pixel = 0; pixel < mask.data.length; pixel++) {
            image.data.set(shade, pixel * 4)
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
  }, [url, assetId, adjustments, index, color])

  return (
    <canvas
      ref={canvasRef}
      data-testid="mask-shade"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}
