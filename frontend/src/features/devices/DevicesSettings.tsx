import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { fetchHelpers, HELPERS_KEY, type DevicesOverview } from '../../shared/api/helpers'
import { useAuth } from '../auth/AuthContext'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
import Section from '../../components/Section'
import { count, t } from '../../shared/i18n'

function summary({ helpers }: DevicesOverview) {
  if (!helpers.length)
    return t('This server does all the work itself. A faster computer can help it.')
  const there = helpers.filter(({ state }) => state === 'working' || state === 'ready').length
  if (helpers.length === 1)
    return there
      ? t('{name} helps this server.', { name: helpers[0].name })
      : t('{name} helps this server, but is not ready at the moment.', { name: helpers[0].name })
  return count(
    there,
    '{length} computers help this server. {n} of them is ready.',
    '{length} computers help this server. {n} of them are ready.',
    { length: helpers.length }
  )
}

/** The way to the page about the devices, with what matters most. */
export default function DevicesSettings({
  exitLink,
}: {
  exitLink: React.AnchorHTMLAttributes<HTMLAnchorElement>
}) {
  const { user } = useAuth()
  const { data, isPending, error, refetch, isFetching } = useQuery({
    queryKey: HELPERS_KEY,
    queryFn: fetchHelpers,
    enabled: Boolean(user?.is_owner),
  })
  if (!user?.is_owner) return null
  return (
    <Section
      title={t('Devices')}
      hint={data ? summary(data) : t('Which computers work for this server.')}
    >
      {isPending ? (
        <Loading>{t('Loading the devices…')}</Loading>
      ) : error ? (
        <LoadFailed onRetry={refetch} busy={isFetching}>
          {t('Could not load the devices. {message}', { message: error.message })}
        </LoadFailed>
      ) : null}
      <Link to="/devices" {...exitLink} className="btn btn--secondary aria-disabled:opacity-50">
        {t('Show devices')}
      </Link>
    </Section>
  )
}
