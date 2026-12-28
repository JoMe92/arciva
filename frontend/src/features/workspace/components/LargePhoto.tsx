import { useEffect, useState, type ComponentProps } from 'react'
import { isLoaded, noteLoaded, pauseFor } from '../passing'

/** Ends the request for a photo that is no longer on the page. */
const endWhenGone = (image: HTMLImageElement | null) => {
  if (!image) return
  return () =>
    // In development, React also calls this for an image that stays.
    queueMicrotask(() => {
      if (!image.isConnected && !image.complete) image.removeAttribute('src')
    })
}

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
  const [waits, setWaits] = useState(() => pauseFor(photoId) > 0 && !isLoaded(src))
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
      ref={endWhenGone}
      src={src}
      onLoad={(event) => {
        noteLoaded(src)
        onLoad?.(event)
      }}
    />
  )
}
