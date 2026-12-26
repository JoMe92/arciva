import type { Gallery } from '../../shared/api/galleries'
import { fromServer, t } from '../../shared/i18n'

export const hasEnded = ({ expires_at }: Gallery) =>
  expires_at !== null && new Date(expires_at).getTime() <= Date.now()

/** Whether visitors can see the gallery, and what is in the way. */
export function GalleryState({ gallery }: { gallery: Gallery }) {
  const { finished, total } = gallery
  if (gallery.status === 'rendering')
    return (
      <p role="status" className="field-hint">
        {t('{finished} of {total} photos are ready.', { finished, total })}
      </p>
    )
  if (gallery.status === 'failed')
    return (
      <p className="message message--danger">
        {t(
          'Only {finished} of {total} photos could be prepared. Open the gallery, choose “Update photos”, and add the missing ones again.',
          { finished, total }
        )}
      </p>
    )
  if (!gallery.on_host || hasEnded(gallery)) return null
  if (gallery.publish_problem)
    return (
      <p role="status" className="message message--warning">
        {fromServer(gallery.publish_problem)}{' '}
        {t('Visitors do not see the latest state yet. Arciva tries again by itself.')}
      </p>
    )
  if (!gallery.link)
    return (
      <p className="message message--warning">
        {t('No gallery host is connected, so nobody can open this gallery.')}
      </p>
    )
  if (!gallery.published)
    return (
      <p role="status" className="field-hint">
        {t('The photos are being uploaded. The link works in a moment.')}
      </p>
    )
  return null
}
