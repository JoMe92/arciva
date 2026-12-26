import type { PhotoPlace } from '../shared/photoPlaces'
import { CloudIcon } from '../shared/icons/CloudIcon'
import { OnPhoneIcon } from '../shared/icons/OnPhoneIcon'
import { t } from '../shared/i18n'

/** For the name of a tile, which hides the sign from screen readers. */
export const placeText = (place: PhotoPlace | undefined) =>
  place === 'server'
    ? t('opens only with the server')
    : place === 'phone'
      ? t('opens without a connection')
      : ''

/** Without a connection: whether a photo opens from this phone, or only with the server. */
export default function PlaceSign({
  place,
  className = 'h-3.5 w-3.5',
}: {
  place: PhotoPlace
  className?: string
}) {
  const Icon = place === 'server' ? CloudIcon : OnPhoneIcon
  return (
    <span className="inline-flex" title={placeText(place)} data-place={place}>
      <Icon className={className} />
    </span>
  )
}
