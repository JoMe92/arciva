import { useLayoutEffect, useMemo, useRef } from 'react'
import { createDefaultQuickFixState, renderedPayload, type QuickFixState } from '../quickFixState'
import { useThumbRender } from '../worker/useThumbRender'

/** The small picture of a photo as it would look with a look. */
export function LookPreview({
  photoId,
  src,
  name,
  look,
  film,
}: {
  photoId: string
  src: string
  name: string
  look: QuickFixState
  /** A scan is developed first. */
  film: QuickFixState['film']
}) {
  // Layers may need masks of the photo in full size, which a tile does not show anyway.
  const adjustments = useMemo(
    () =>
      renderedPayload({
        ...look,
        film,
        crop: createDefaultQuickFixState().crop,
        layers: [],
        retouch: [],
      }),
    [film, look]
  )
  // The grid keeps one picture for each photo, so a look has a name of its own.
  const image = useThumbRender(`${photoId}:look:${name}`, src, adjustments)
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
}
