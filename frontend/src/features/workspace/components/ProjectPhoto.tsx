import type { ComponentProps } from 'react'
import ZoomablePhoto from '../../hub/components/ZoomablePhoto'
import { quickFixStateToPayload, type QuickFixState } from '../quickFixState'
import type { Photo } from '../types'
import { usePhonePicture } from '../worker/usePhonePicture'

type OwnProps =
  | 'assetId'
  | 'name'
  | 'placeholder'
  | 'preview'
  | 'previewComplete'
  | 'adjustments'
  | 'onPhone'
  | 'width'
  | 'height'

/** A photo with its edits, in the slideshow and in the comparison. */
export default function ProjectPhoto({
  photo,
  state,
  ...rest
}: { photo: Photo; state?: QuickFixState } & Omit<ComponentProps<typeof ZoomablePhoto>, OwnProps>) {
  const payload = state && photo.hasEdits ? quickFixStateToPayload(state) : null
  const made = usePhonePicture(photo, payload ? state : null)
  // Only the small picture of the server has the adjustments. The real pixels follow.
  const small = payload && !photo.onPhone
  return (
    <ZoomablePhoto
      {...rest}
      assetId={photo.id}
      name={photo.name}
      // It would look out from behind a photo with a crop.
      placeholder={made ? null : photo.thumbSrc}
      preview={small ? photo.thumbSrc : (made ?? photo.previewSrc)}
      previewComplete={!small}
      adjustments={small ? payload : null}
      onPhone={photo.onPhone}
      width={photo.pixelWidth}
      height={photo.pixelWidth && photo.aspectRatio ? photo.pixelWidth / photo.aspectRatio : null}
    />
  )
}
