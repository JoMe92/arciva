import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { createDefaultQuickFixState, renderedPayload, type QuickFixState } from '../quickFixState'
import { useThumbRender } from '../worker/useThumbRender'

/** Enough for a third of a phone with three pixels for each of its points. */
const EDGE = 360

/** The small picture of a photo with other edits, such as a look. */
export const LookPreview = memo(function LookPreview({
  photoId,
  src,
  name,
  state,
}: {
  photoId: string
  src: string
  /** Differs for each picture of the same photo. */
  name: string
  state: QuickFixState
}) {
  // Layers may need masks of the photo in full size, which a tile does not show anyway.
  const adjustments = useMemo(
    () =>
      renderedPayload({
        ...state,
        crop: createDefaultQuickFixState().crop,
        layers: [],
        retouch: [],
      }),
    [state]
  )
  // The grid keeps one picture for each photo, so this one has a name of its own.
  const image = useThumbRender(`${photoId}:look:${name}`, src, adjustments, true, EDGE)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return
    if (canvas.width !== image.width) canvas.width = image.width
    if (canvas.height !== image.height) canvas.height = image.height
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  return (
    <span className="relative block aspect-[4/3] w-full bg-surface-placeholder" aria-hidden="true">
      <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {image ? (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </span>
  )
})
