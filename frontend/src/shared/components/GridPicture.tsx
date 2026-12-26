import { useEffect, useLayoutEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import { useMayLoad } from '../hooks/useFastScroll'
import { loadNext, queueImage } from '../imageQueue'

/** An image that takes less than this was in the cache. Fading it in would only flicker. */
const AT_ONCE_MS = 100

/** Files that were shown before, so the browser most likely has them. */
const shown = new Set<string>()

/**
 * Where a photo will be: a quiet area in its shape. Needs a parent with a position, which
 * must be a square if there is a `ratio`. Without one, the area fills the parent.
 */
export function PhotoArea({ ratio }: { ratio?: number | null }) {
  const edge = ratio ? `${50 * (1 - Math.min(ratio, 1 / ratio))}%` : 0
  return (
    <span
      aria-hidden="true"
      className="photo-place"
      style={{ inset: ratio && ratio < 1 ? `0 ${edge}` : `${edge} 0` }}
    />
  )
}

type GridPictureProps = ImgHTMLAttributes<HTMLImageElement> & {
  src: string
  /** Width by height of a photo that is shown whole. Others fill the tile. */
  ratio?: number | null
  /** Something else is drawn over the photo, maybe in another shape. */
  covered?: boolean
}

/**
 * The picture of a tile in a grid that only creates the tiles near the screen. It keeps the
 * place of the photo until the photo can be painted, and does not load it if the tile is
 * gone before its turn.
 */
export function GridPicture({ ratio, covered, ...image }: GridPictureProps) {
  const { src, srcSet, onLoad } = image
  const known = shown.has(src)
  const mayLoad = useMayLoad(known)
  const [begun, setBegun] = useState(known)
  const imageRef = useRef<HTMLImageElement>(null)
  const createdRef = useRef(0)
  useLayoutEffect(() => {
    createdRef.current = performance.now()
  }, [])

  const waits = mayLoad && !begun
  useLayoutEffect(() => {
    if (waits && imageRef.current) return queueImage(imageRef.current, () => setBegun(true))
  }, [waits])
  // By now all tiles of this step are in the queue, so the nearest one can be chosen.
  useEffect(() => {
    if (waits) loadNext()
  }, [waits])

  return (
    <>
      <img
        alt=""
        decoding="async"
        {...image}
        ref={imageRef}
        src={begun ? src : undefined}
        srcSet={begun ? srcSet : undefined}
        data-waits={begun ? undefined : ''}
        onLoad={(event) => {
          const img = event.currentTarget
          shown.add(src)
          onLoad?.(event)
          const show = () => {
            // Not a state of React: hundreds of tiles would be rendered once more.
            img.dataset.there ??=
              performance.now() - createdRef.current > AT_ONCE_MS ? 'late' : 'at-once'
          }
          // A loaded image is only painted some frames later, when it is decoded.
          if (img.decode) img.decode().then(show, show)
          else show()
        }}
      />
      {covered ? null : <PhotoArea ratio={ratio} />}
    </>
  )
}
