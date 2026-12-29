import { useHoldsBack, usePicture } from '../shared/mobileData'
import BlurredPhoto from './BlurredPhoto'

/** The cover of a project, or the sign that it is not on this phone and may not be loaded now. */
export default function CoverPicture({
  src,
  srcSet,
  sizes,
  className = '',
}: {
  src: string
  srcSet?: string
  sizes?: string
  className?: string
}) {
  const picture = usePicture(src)
  const holdsBack = useHoldsBack()
  if (picture !== 'load')
    return <BlurredPhoto placeholder={null} signed={picture === 'missing'} className={className} />
  return (
    <img
      src={src}
      // The other sizes may not be here, even if this one is.
      srcSet={holdsBack ? undefined : srcSet}
      sizes={sizes}
      alt=""
      className={`object-cover ${className}`}
      loading="lazy"
      decoding="async"
    />
  )
}
