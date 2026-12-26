import { useCallback, useRef, type ImgHTMLAttributes } from 'react'
import { useMayLoad } from '../hooks/useFastScroll'

/** An image that takes less than this was in the cache. Fading it in would only flicker. */
const AT_ONCE_MS = 100

/** Files that were shown before, so the browser most likely has them. */
const shown = new Set<string>()

/**
 * Where a photo will be: a quiet area in its shape. Needs a parent with a position, which
 * must be a square if there is a `ratio`. Without one, the area fills the parent.
 */
export function PhotoPlace({ ratio }: { ratio?: number | null }) {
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
 * place of the photo until the photo can be painted, and no longer loads it when the tile
 * is gone.
 */
export function GridPicture({ ratio, covered, ...image }: GridPictureProps) {
  const { src, onLoad } = image
  const mayLoad = useMayLoad(shown.has(src))
  const createdRef = useRef(0)
  const attach = useCallback((img: HTMLImageElement | null) => {
    if (!img) return
    createdRef.current = performance.now()
    // After a jump, dozens of images begin at once. The browser asks for them only after
    // this, so what is on the screen comes before what is prepared around it.
    const { top, bottom } = img.getBoundingClientRect()
    if (bottom > 0 && top < window.innerHeight) img.fetchPriority = 'high'
    return () =>
      // Later, because React also calls this for an image that stays.
      queueMicrotask(() => {
        if (img.isConnected || img.complete) return
        // The browser goes on loading images that left the page. Hundreds of them would
        // delay those on the screen.
        img.removeAttribute('srcset')
        img.removeAttribute('src')
      })
  }, [])

  return (
    <>
      {mayLoad ? (
        <img
          alt=""
          decoding="async"
          {...image}
          ref={attach}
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
      ) : null}
      {covered ? null : <PhotoPlace ratio={ratio} />}
    </>
  )
}
