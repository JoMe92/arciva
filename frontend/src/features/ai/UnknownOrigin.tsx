import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchSortOut } from '../../shared/api/discard'
import { countPhotos } from '../../shared/countPhotos'
import { t } from '../../shared/i18n'

/**
 * Photos of a computer can be among them after an update. Without this, somebody who has never
 * used the page for phone photos would not find out why the AI leaves them out.
 */
export default function UnknownOrigin() {
  const { data } = useQuery({
    queryKey: ['imagehub-sort-out'],
    queryFn: fetchSortOut,
    retry: false,
  })
  if (!data?.unknown.photos) return null
  return (
    <div className="message space-y-2">
      <p>
        {t('It is not known whether {count} are from your phone.', {
          count: countPhotos(data.unknown.photos),
        })}{' '}
        {t('The AI does not look at them until you say so.')}
      </p>
      <Link to="/sort-out" className="btn btn--secondary btn--compact">
        {t('Sort out phone photos')}
      </Link>
    </div>
  )
}
