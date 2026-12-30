import { DownloadIcon } from '../shared/icons/FeedbackIcons'
import { formatBytes } from '../shared/format'
import { count, t } from '../shared/i18n'
import { addressOf, photoUrl, type Photo } from './api'

/** "48 photos, 620 MB". A gallery host of an earlier version does not say the size. */
function describe(photos: Photo[]): string {
  const known = photos.every(({ bytes }) => bytes)
  const size = photos.reduce((sum, { bytes }) => sum + (bytes ?? 0), 0)
  return [
    count(photos.length, '{n} photo', '{n} photos'),
    known && photos.length ? formatBytes(size) : null,
  ]
    .filter(Boolean)
    .join(', ')
}

/** All photos of the gallery, or the selected ones. */
export function DownloadLink({
  token,
  photos,
  all = false,
  primary = false,
}: {
  token: string
  photos: Photo[]
  all?: boolean
  primary?: boolean
}) {
  const what = describe(photos)
  const single = all && photos.length === 1
  const numbers = photos.map(({ number }) => number).join(',')
  return (
    <a
      // A single photo needs no ZIP, which phones first have to unpack.
      href={
        photos.length === 1
          ? photoUrl(token, photos[0], 'download')
          : `${addressOf(token)}/download${all ? '' : `?numbers=${numbers}`}`
      }
      download
      className={`btn max-w-full ${primary ? 'btn--primary' : 'btn--secondary'}`}
    >
      <DownloadIcon className="h-4 w-4 flex-shrink-0" />
      {single
        ? photos[0].bytes
          ? t('Download photo ({size})', { size: formatBytes(photos[0].bytes) })
          : t('Download photo')
        : all
          ? t('Download all ({what})', { what })
          : t('Download selected ({what})', { what })}
    </a>
  )
}

/** Where the file goes on a phone, because nothing there shows it. */
export function PhoneHint({ single }: { single: boolean }) {
  const isApple = /iPhone|iPad/.test(navigator.userAgent)
  if (!isApple && !/Android/.test(navigator.userAgent)) return null
  if (single)
    return (
      <p className="field-hint">{t('You can find the photo in Downloads in your files app.')}</p>
    )
  return (
    <p className="field-hint mt-2">
      {isApple
        ? t(
            'Several photos come as one ZIP file. You find it in the app Files, under Downloads. Tap it there to unpack it.'
          )
        : t(
            'Several photos come as one ZIP file. You find it in the app for files, under Downloads. Tap it there to unpack it.'
          )}{' '}
      {t('For a single photo, open it and tap Download.')}
    </p>
  )
}
