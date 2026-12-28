import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createDefaultQuickFixState, renderedPayload, type QuickFixState } from '../quickFixState'
import { developedThumb, type PreviewPhoto } from '../utils'
import { useThumbRender } from '../worker/useThumbRender'

/** Enough for a third of a phone with three pixels for each of its points. */
const EDGE = 360

/** The small picture of a photo with other edits, such as a look. */
export const LookPreview = memo(function LookPreview({
  photo,
  name,
  state,
}: {
  photo: PreviewPhoto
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
  // A RAW file has the colors of its camera profile, which the look may have changed.
  const src = developedThumb(photo, state)
  const tileRef = useRef<HTMLSpanElement | null>(null)
  const [inSight, setInSight] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (!tileRef.current || typeof IntersectionObserver === 'undefined') return
    const watcher = new IntersectionObserver((entries) =>
      setInSight(entries[entries.length - 1].isIntersecting)
    )
    watcher.observe(tileRef.current)
    return () => watcher.disconnect()
  }, [])
  // The grid keeps one picture for each photo, so this one has a name of its own.
  const image = useThumbRender(`${photo.id}:look:${name}`, src, adjustments, true, {
    edge: EDGE,
    inSight,
    exact: true,
  })
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return
    if (canvas.width !== image.width) canvas.width = image.width
    if (canvas.height !== image.height) canvas.height = image.height
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  return (
    <span
      ref={tileRef}
      className="relative block aspect-[3/2] w-full flex-none bg-surface-muted"
      aria-hidden="true"
    >
      {/* Until its own picture is there, a tile with edits stays empty: the photo without them
          would look like a look that does nothing. */}
      {adjustments ? null : (
        <img
          key={src}
          src={src ?? undefined}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {image ? (
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-cover" />
      ) : null}
    </span>
  )
})
