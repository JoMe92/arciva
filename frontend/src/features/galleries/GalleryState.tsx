import type { Gallery } from '../../shared/api/galleries'
import { fromServer, t } from '../../shared/i18n'

export const hasEnded = ({ expires_at }: Gallery) =>
  expires_at !== null && new Date(expires_at).getTime() <= Date.now()

const Progress = ({
  label,
  value,
  max,
  children,
}: {
  label: string
  value: number
  max: number
  children: string
}) => (
  <div>
    <progress aria-label={label} value={value} max={max} />
    <p className="field-hint tabular-nums">{children}</p>
  </div>
)

/** Whether visitors can see the gallery, and what is in the way. */
export function GalleryState({ gallery }: { gallery: Gallery }) {
  const { finished, total } = gallery
  if (gallery.status === 'rendering')
    return (
      <Progress label={t('Finished photos')} value={finished} max={total}>
        {gallery.on_host && !gallery.published
          ? t('{finished} of {total} photos are ready. Then they are uploaded.', {
              finished,
              total,
            })
          : t('{finished} of {total} photos are ready.', { finished, total })}
      </Progress>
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
    return typeof gallery.uploaded === 'number' ? (
      <Progress label={t('Uploaded photos')} value={gallery.uploaded} max={total}>
        {t('{uploaded} of {total} photos are uploaded. The link works after that.', {
          uploaded: gallery.uploaded,
          total,
        })}
      </Progress>
    ) : (
      <p role="status" className="field-hint">
        {t('The photos are being uploaded. The link works after that.')}
      </p>
    )
  return null
}
