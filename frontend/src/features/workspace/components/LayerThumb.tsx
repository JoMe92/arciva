import { memo, useEffect, useMemo, useRef } from 'react'
import { cropToPayload, geometryToPayload } from '../edits/crop'
import { detailToPayload } from '../edits/detail'
import { filmToPayload } from '../edits/develop'
import { isWaiting } from '../layers/templates'
import type { MaskPart } from '../layers/types'
import type { QuickFixState } from '../quickFixState'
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
  const parts = state.layers[index]?.mask
  const covered = !parts?.length
  const { crop, geometry, film, detail, retouch } = state
  // The renderer reads masks before light, color and the other layers. Send just this one,
  // at the same index even when it moves. A saved slider can give us a copy of the same mask.
  const request = useMemo(() => {
    if (!parts?.length || (parts[0].op !== 'subtract' && isWaiting(parts))) return null
    return JSON.stringify({
      ...cropToPayload(crop),
      ...geometryToPayload(geometry),
      // The worker needs the same color conversion as for the open photo.
      ...filmToPayload(film),
      ...(parts.some(readsPhoto) && { retouch, denoise: detailToPayload(detail).denoise }),
      layers: [{ mask: parts }],
    })
  }, [parts, crop, geometry, film, detail, retouch])
  const url = source?.url
  const assetId = source?.assetId

  useEffect(() => {
    if (!request || !url || !assetId) return
    const controller = new AbortController()
    const { signal } = controller
    const draw = async () => {
      const mask = await renderLayerMask({ url, assetId }, JSON.parse(request), 0, signal)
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
  }, [assetId, request, url])

  return (
    <span
      aria-hidden="true"
      className={`layer-thumb grid h-8 w-8 flex-shrink-0 place-items-center overflow-hidden rounded border border-border-strong ${covered ? 'bg-white' : 'bg-black'}`}
    >
      {request ? (
        <canvas ref={canvasRef} width={1} height={1} className="max-h-full max-w-full" />
      ) : null}
    </span>
  )
})
