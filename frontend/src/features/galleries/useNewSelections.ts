import { useQuery } from '@tanstack/react-query'
import { fetchGalleries } from '../../shared/api/galleries'

/** How many selections have arrived that the user has not looked at. */
export function useNewSelections(): number {
  const { data } = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchGalleries,
    // A client may take days. Coming back to the window asks again.
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
  return data?.filter(({ selection_new }) => selection_new).length ?? 0
}
