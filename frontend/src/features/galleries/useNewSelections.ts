import { useQuery } from '@tanstack/react-query'
import { fetchGalleries } from '../../shared/api/galleries'
import { canDo } from '../../shared/library'

/** How many selections have arrived that the user has not looked at. */
export function useNewSelections(): number {
  const { data } = useQuery({
    queryKey: ['galleries'],
    queryFn: fetchGalleries,
    enabled: canDo('galleries'),
    // A client may take days. Coming back to the window asks again.
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
  return data?.filter(({ selection_new }) => selection_new).length ?? 0
}
