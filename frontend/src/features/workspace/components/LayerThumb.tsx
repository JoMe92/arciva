import { memo, useEffect, useRef } from 'react'
import { renderedPayload, type QuickFixState } from '../quickFixState'
import type { MaskPart } from '../layers/types'
import { renderLayerMask, type PhotoSource } from '../worker/client'

const EDGE = 64

/** They depend on what the photo shows, not only on its frame. */
const readsPhoto = (part: MaskPart) => part.type === 'luma' || part.type === 'color'

/**
 * A small picture of the mask, white where the layer applies. Comparing long strokes takes time,
 * so it is not done again for every movement of the brush.
 */
export const LayerThumb = memo(function LayerThumb({
  source,
  state,
  index,
}: {
  source: PhotoSource | null
  /** Without a slider that is moving, or it would be drawn again for every step. */
  state: QuickFixState
  index: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layer = state.layers[index]
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  })
  const { crop, geometry, retouch } = state
  // Nothing else changes the mask.
  const drawn = JSON.stringify([
    layer?.mask,
    crop,
    geometry,
    layer?.mask.some(readsPhoto) ? retouch : null,
  ])
  const covered = !layer?.mask.length
  const url = source?.url
  const assetId = source?.assetId

  useEffect(() => {
    if (covered || !url || !assetId) return
    const controller = new AbortController()
    const { signal } = controller
    const draw = async () => {
      const adjustments = renderedPayload(stateRef.current)
      if (!adjustments) return
      const mask = await renderLayerMask({ url, assetId }, adjustments, index, signal)
      const canvas = canvasRef.current
      const context = canvas?.getContext('2d')
      if (signal.aborted || !canvas || !context) return
      const scale = EDGE / Math.max(mask.width, mask.height)
      canvas.width = Math.max(1, Math.round(mask.width * scale))
      canvas.height = Math.max(1, Math.round(mask.height * scale))
      const image = new ImageData(canvas.width, canvas.height)
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          const from = Math.floor(y / scale) * mask.width + Math.floor(x / scale)
          const at = (y * canvas.width + x) * 4
          image.data.fill(mask.data[from], at, at + 3)
          image.data[at + 3] = 255
        }
      context.putImageData(image, 0, 0)
    }
    draw().catch((error) => {
      if (!signal.aborted) console.error('The mask could not be drawn', error)
    })
    return () => controller.abort()
  }, [assetId, covered, drawn, index, url])

  return (
    <span
      aria-hidden="true"
      className={`layer-thumb grid h-8 w-8 flex-shrink-0 place-items-center overflow-hidden rounded border border-border-strong ${covered ? 'bg-white' : 'bg-black'}`}
    >
      {covered ? null : (
        <canvas ref={canvasRef} width={1} height={1} className="max-h-full max-w-full" />
      )}
    </span>
  )
})
