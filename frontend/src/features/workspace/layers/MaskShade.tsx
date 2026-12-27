import { useEffect, useRef } from 'react'
import type { QuickFixAdjustments } from '../worker/client'
import { renderLayerMask, type PhotoSource } from '../worker/client'
import { MASK_COLORS, type MaskColor } from './maskDisplay'

const STRENGTH = 0.55

/** One color for each value of the mask, as setting it byte by byte takes ten times as long. */
function shadeColors(color: MaskColor): Uint32Array {
  const { rgb } = MASK_COLORS.find(({ value }) => value === color)!
  const bytes = new Uint8ClampedArray(256 * 4)
  for (let value = 0; value < 256; value++) bytes.set([...rgb, value * STRENGTH], value * 4)
  return new Uint32Array(bytes.buffer)
}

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
  /** As large as a photo, so it is not made again for each movement. */
  const imageRef = useRef<ImageData | null>(null)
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
          let image = imageRef.current
          if (image?.width !== mask.width || image.height !== mask.height)
            image = imageRef.current = new ImageData(mask.width, mask.height)
          if (canvas.width !== mask.width) canvas.width = mask.width
          if (canvas.height !== mask.height) canvas.height = mask.height
          const colors = shadeColors(colorRef.current)
          const pixels = new Uint32Array(image.data.buffer)
          for (let at = 0; at < pixels.length; at++) pixels[at] = colors[mask.data[at]]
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
