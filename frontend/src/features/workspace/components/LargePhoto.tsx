import { useContext, useEffect, useState, type ComponentProps } from 'react'
import { ImageHistory } from '../../../shared/recentImages'
import { preferPreview } from '../../../shared/imageQueue'
import { pauseFor } from '../passing'

/**
 * The large file of a photo. Whoever goes through the photos quickly only loads the one where
 * they stay; the small picture in `style` holds its place. Needs `key`, one for each photo.
 */
export function LargePhoto({
  photoId,
  src,
  onLoad,
  ...image
}: { photoId: string; src: string } & Omit<ComponentProps<'img'>, 'src' | 'ref'>) {
  const history = useContext(ImageHistory)
  const [waits, setWaits] = useState(() => pauseFor(photoId) > 0 && !history.get(src))
  useEffect(() => {
    if (!waits) return
    const timer = setTimeout(() => setWaits(false), pauseFor(photoId))
    return () => clearTimeout(timer)
  }, [photoId, waits])
  if (waits)
    return (
      <span
        role="img"
        aria-label={image.alt}
        className={`block ${image.className}`}
        style={image.style}
      />
    )
  return (
    <img
      {...image}
      ref={preferPreview}
      fetchPriority="high"
      src={src}
      onLoad={(event) => {
        history.note(src)
        onLoad?.(event)
      }}
    />
  )
}
