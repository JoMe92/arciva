import { useQuery } from '@tanstack/react-query'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
import { fetchNetworkAccess } from '../../shared/api/network'
import { t } from '../../shared/i18n'
import { serverOrigin } from '../../shared/native'
import { isOnlyHere } from './connectLink'

/** The other device needs the server behind the iOS app or the desktop's local window. */
export function useServerAddress() {
  const server = serverOrigin()
  const local = isOnlyHere(server)
  const { data, isPending, isFetchedAfterMount, error, refetch } = useQuery({
    queryKey: ['network-access'],
    queryFn: fetchNetworkAccess,
    enabled: local,
  })
  if (!local) return { address: server }

  // Settings may have cached an address from a network the computer has since left.
  if (isPending || !isFetchedAfterMount) return { notice: <Loading>{t('Loading…')}</Loading> }
  if (error) {
    return {
      notice: (
        <LoadFailed onRetry={refetch}>
          {t('Could not check network access. {message}', { message: error.message })}
        </LoadFailed>
      ),
    }
  }
  const address = data.enabled && data.urls.find((url) => !isOnlyHere(url))
  if (address) return { address }

  return {
    notice: (
      <p role="status" className="message message--warning">
        {data.available
          ? t(
              'Other devices cannot reach Arciva here. Check Settings → Server → Phone and other devices.'
            )
          : t(
              'This address works only on this computer. Open Arciva with the address that your other devices use, and connect from there.'
            )}
      </p>
    ),
  }
}
