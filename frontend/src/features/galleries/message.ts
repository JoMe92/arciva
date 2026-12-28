import { galleryLink, type Gallery } from '../../shared/api/galleries'
import { formatDate } from '../../shared/format'
import { t } from '../../shared/i18n'

/** To paste into an email or a chat. It only says that there is a password. */
export const galleryMessage = (gallery: Gallery) =>
  [
    t('Here are the photos “{title}”:', { title: gallery.title }),
    galleryLink(gallery),
    '',
    gallery.expires_at
      ? t('The link works until {day}.', { day: formatDate(gallery.expires_at) })
      : null,
    gallery.has_password
      ? t('The photos have a password. I will send it to you separately.')
      : null,
  ]
    .filter((line) => line !== null)
    .join('\n')
    .trim()
