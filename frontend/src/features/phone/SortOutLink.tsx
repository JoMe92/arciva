import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchSortOut } from '../../shared/api/discard'
import { countPhotos } from '../../shared/countPhotos'
import { formatBytes } from '../../shared/formatBytes'
import { useServerCan } from '../../shared/hooks/useServerCan'
import { t } from '../../shared/i18n'

/** On the page of the backup: what of the phone is in Arciva, and the way to sort it out. */
export default function SortOutLink() {
  const can = useServerCan('phone-ai')
  const { data } = useQuery({
    queryKey: ['imagehub-sort-out'],
    queryFn: fetchSortOut,
    enabled: can === true,
    retry: false,
  })
  if (!can || !data || !(data.everything.photos || data.unknown.photos)) return null
  const { everything, suggested, unknown } = data
  return (
    <section
      aria-label={t('Sort out phone photos')}
      className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface p-4 text-body"
    >
      <p className="min-w-0 flex-1">
        {t('{count} from your phone in Arciva, {size}.', {
          count: countPhotos(everything.photos),
          size: formatBytes(everything.bytes),
        })}{' '}
        {suggested.photos
          ? t('The AI suggests to delete {count}.', { count: countPhotos(suggested.photos) })
          : null}{' '}
        {unknown.photos
          ? t('It is not known whether {count} are from your phone.', {
              count: countPhotos(unknown.photos),
            })
          : null}
      </p>
      <Link to="/sort-out" className="btn btn--secondary">
        {t('Sort out phone photos')}
      </Link>
    </section>
  )
}
