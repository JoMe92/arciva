import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchHomeWaiting, HOME_WAITING_KEY } from '../api/homeStorage'
import { canDo } from '../library'

const SOON_MS = 5_000
const LATER_MS = 5 * 60_000

/** Photos that only this server has. Empty without a storage at home. */
export function useHomeWaiting({ soon = false }: { soon?: boolean } = {}) {
  const { data, dataUpdatedAt, refetch } = useQuery({
    queryKey: HOME_WAITING_KEY,
    queryFn: fetchHomeWaiting,
    enabled: canDo('server'),
    staleTime: SOON_MS,
    refetchInterval: (query) =>
      query.state.data?.connected && (soon || query.state.data.asset_ids.length)
        ? SOON_MS
        : LATER_MS,
  })
  const ids = useMemo(() => new Set(data?.asset_ids), [data])
  return {
    ids,
    connected: data?.connected ?? false,
    there: data?.there ?? false,
    updatedAt: dataUpdatedAt,
    refetch,
  }
}
