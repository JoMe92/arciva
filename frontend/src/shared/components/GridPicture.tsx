import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ImgHTMLAttributes,
} from 'react'
import { PassingContext, useMayLoad } from '../hooks/useFastScroll'
import { ImageHistory, OpenThumbnail } from '../recentImages'
import { decodeImage, loadNext, queueImage, releaseImage } from '../imageQueue'

/** An image that takes less than this was in the cache. Fading it in would only flicker. */
const AT_ONCE_MS = 100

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
export function GridPicture(props: GridPictureProps) {
  const history = useContext(ImageHistory)
  // Keep a late event or an old decode from revealing a replacement image.
  return <Tile key={`${history.account} ${props.src}`} {...props} />
}

function Tile({ ratio, covered, ...image }: GridPictureProps) {
  const { src, srcSet, onLoad } = image
  const history = useContext(ImageHistory)
  const grid = useContext(PassingContext)
  const known = Boolean(history.get(src))
  const open = useContext(OpenThumbnail)
  const mayLoad = useMayLoad(known || open)
  const [begun, setBegun] = useState(known || open)
  if (open && !begun) setBegun(true)
  const imageRef = useRef<HTMLImageElement>(null)
  const createdRef = useRef(0)
  useLayoutEffect(() => {
    createdRef.current = performance.now()
    const img = imageRef.current!
    return () => releaseImage(img)
  }, [])

  const waits = mayLoad && !begun
  useLayoutEffect(() => {
    if (waits && imageRef.current) return queueImage(imageRef.current, grid, () => setBegun(true))
  }, [waits, grid])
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
        onError={(event) => {
          history.forget(src)
          image.onError?.(event)
        }}
        onLoad={(event) => {
          const img = event.currentTarget
          const selected = img.currentSrc || src
          history.note(src, selected)
          onLoad?.(event)
          decodeImage(img, grid, () => {
            if ((img.currentSrc || src) !== selected) return
            // Not a state of React: hundreds of tiles would be rendered once more.
            img.dataset.there ??=
              !known && performance.now() - createdRef.current > AT_ONCE_MS ? 'late' : 'at-once'
          })
        }}
      />
      {covered ? null : <PhotoArea ratio={ratio} />}
    </>
  )
}
