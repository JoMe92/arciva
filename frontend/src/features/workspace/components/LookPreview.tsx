import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CROP_DEFAULTS } from '../edits/crop'
import { renderedPayload, type QuickFixState } from '../quickFixState'
import { developedThumb, type PreviewPhoto } from '../utils'
import { useThumbRender } from '../worker/useThumbRender'

/** Enough for a third of a phone with three pixels for each of its points. */
const EDGE = 360

type PreviewProps = {
  photo: PreviewPhoto
  /** Differs for each picture of the same photo. */
  name: string
  /** With a function, applying the look also waits until the tile is visible. */
  state: QuickFixState | (() => QuickFixState)
  /** Only for portable layers. A photo's own layers can need full-size masks. */
  includeLayers?: boolean
}

/** The small picture of a photo with other edits, such as a look. */
export const LookPreview = memo(function LookPreview(props: PreviewProps) {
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
  // Keep the space, but release the canvas and its pixels as the list scrolls past.
  return (
    <span
      ref={tileRef}
      className="relative block aspect-[3/2] w-full flex-none bg-surface-muted"
      aria-hidden="true"
    >
      {inSight ? <Picture {...props} /> : null}
    </span>
  )
})

function Picture({ photo, name, state: edits, includeLayers = false }: PreviewProps) {
  const state = useMemo(() => (typeof edits === 'function' ? edits() : edits), [edits])
  const adjustments = useMemo(
    () =>
      renderedPayload({
        ...state,
        crop: CROP_DEFAULTS,
        layers: includeLayers ? state.layers : [],
        retouch: [],
      }),
    [includeLayers, state]
  )
  // A RAW file has the colors of its camera profile, which the look may have changed.
  const src = developedThumb(photo, state)
  // The grid keeps one picture for each photo, so this one has a name of its own.
  const image = useThumbRender(`${photo.id}:look:${name}`, src, adjustments, true, {
    edge: EDGE,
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
    <>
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
    </>
  )
}
